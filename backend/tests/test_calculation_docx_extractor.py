import importlib.util
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[2]
EXTRACTOR_PATH = ROOT / "backend/scripts/extract-g12-calculations.py"
SPEC = importlib.util.spec_from_file_location("calculation_extractor", EXTRACTOR_PATH)
EXTRACTOR = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(EXTRACTOR)
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def make_docx(path, paragraphs):
    document = ET.Element(W + "document")
    body = ET.SubElement(document, W + "body")
    for paragraph_data in paragraphs:
        text, include_image, *formatting = paragraph_data
        paragraph = ET.SubElement(body, W + "p")
        if text:
            run = ET.SubElement(paragraph, W + "r")
            if formatting and formatting[0]:
                properties = ET.SubElement(run, W + "rPr")
                ET.SubElement(properties, W + "b")
            ET.SubElement(run, W + "t").text = text
        if include_image:
            ET.SubElement(paragraph, W + "drawing")
    with ZipFile(path, "w") as archive:
        archive.writestr("word/document.xml", ET.tostring(document, encoding="utf-8"))


class CalculationDocxExtractorTests(unittest.TestCase):
    def test_equation_continuation_keeps_lhs_equals_rhs_in_one_line(self):
        lines = [
            ("Δr", "<math><mi>Δr</mi></math>"),
            ("= √109", "= <math><msqrt><mn>109</mn></msqrt></math>"),
            ("= 10.44 m", "= <strong>10.44 m</strong>"),
        ]
        grouped = EXTRACTOR.group_solution_lines(lines)
        self.assertEqual(len(grouped), 2)
        self.assertIn("</math> = <math>", grouped[0])
        self.assertTrue(grouped[1].startswith("= <strong>"))
        self.assertIn("</strong>", grouped[1])

    def test_symbolic_relation_in_a_conceptual_answer_is_not_a_calculation(self):
        conceptual = [{"steps": [("v₀ₓ = vₓ", "<math><mi>v</mi></math>")]}]
        numerical = [{"steps": [("a = 2 m s-2", "<p>a = 2 m s-2</p>")]}]
        self.assertTrue(EXTRACTOR.is_short_answer([], conceptual))
        self.assertFalse(EXTRACTOR.is_short_answer([], numerical))

    def test_short_answer_is_translated_as_paragraph_without_calculation_card(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("No.1.Why does the mercury column remain unchanged?", False),
                ("Ans:", False),
                ("The mercury column is unaffected.", False),
            ])
            translation = {
                "1": {
                    "statement": "mercury column သည် အဘယ်ကြောင့် မပြောင်းလဲသနည်း။",
                    "parts": [],
                    "answer": "mercury column သည် သက်ရောက်မှုမရှိဘဲ မပြောင်းလဲပါ။",
                }
            }
            record = EXTRACTOR.build_cards([path], translation, grade=11)[0]
            markup = record["content"]["html"]
            ET.fromstring(markup)
            self.assertIn('data-answer-kind="short"', markup)
            self.assertIn(
                '<p class="short-answer-translation">mercury column သည် သက်ရောက်မှုမရှိဘဲ မပြောင်းလဲပါ။</p>',
                markup,
            )
            self.assertIn('<p class="short-answer-source">The mercury column is unaffected.</p>', markup)
            self.assertNotIn("အဆင့်လိုက် ဖြေရှင်းချက်", markup)
            self.assertNotIn("တြက္ချက်မှု", markup)
            self.assertNotIn('class="result-card"', markup)

    def test_shared_short_answer_translation_covers_labeled_source_steps(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("No.1.State the conditions of equilibrium.", False),
                ("Ans:", False),
                ("(i) Resultant force = 0", False),
                ("(ii) Resultant torque = 0", False),
            ])
            translation = {
                "1": {
                    "statement": "equilibrium အခြေအနေများကို ဖော်ပြပါ။",
                    "parts": [],
                    "answer": "equilibrium အတွက် resultant force နှင့် resultant torque နှစ်ခုစလုံး သုညဖြစ်ရမည်။",
                }
            }
            record = EXTRACTOR.build_cards([path], translation, grade=11)[0]
            markup = record["content"]["html"]
            self.assertIn(
                '<p class="short-answer-translation">equilibrium အတွက် resultant force နှင့် resultant torque နှစ်ခုစလုံး သုညဖြစ်ရမည်။</p>',
                markup,
            )
            self.assertIn("(i)", markup)
            self.assertIn("(ii)", markup)
            self.assertNotIn('class="result-card"', markup)

    def test_mixed_calculation_and_conceptual_part_keeps_only_numeric_result_card(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("1. (i) Find the frequency. (ii) Why can the result be in error?", False),
                ("Ans:", False),
                ("v = 340 m s-1, f = ?", False),
                ("(i)", False),
                ("f = 680 Hz", False, True),
                ("(ii)", False),
                ("The result can be in error because of end correction.", False),
            ])
            translation = {
                "1": {
                    "statement": "",
                    "parts": [
                        {"label": "i", "text": "frequency ကို ရှာပါ။"},
                        {"label": "ii", "text": "အဖြေသည် အဘယ်ကြောင့် မှားနိုင်သနည်း။"},
                    ],
                    "answerKind": "mixed",
                    "answer": {
                        "statement": "",
                        "parts": [{"label": "ii", "text": "end correction ကြောင့် အဖြေသည် မှားနိုင်သည်။"}],
                    },
                }
            }
            record = EXTRACTOR.build_cards([path], translation, grade=11)[0]
            markup = record["content"]["html"]
            self.assertNotIn('data-answer-kind="short"', markup)
            self.assertIn('<p class="answer-translation">end correction ကြောင့် အဖြေသည် မှားနိုင်သည်။</p>', markup)
            result = markup.split('<section class="result-card">', 1)[1]
            self.assertEqual(result.count('class="result-row"'), 1)
            self.assertIn('<strong>680 Hz</strong>', result)

    def test_preserves_translation_parts_and_answer_steps(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("Eg.1.A body moves for 2 s.", False),
                ("(i) Find its velocity.", False),
                ("Ans:", False),
                ("u = 0 m s-1, t = 2 s", False),
                ("v = ?", False),
                ("v = u + at", False),
                ("= 0 + 1 × 2", False),
                ("v = 2 m s-1", False),
            ])
            translation = {
                "1": {
                    "statement": "ကိုယ်ထည်တစ်ခုသည် ၂ စက္ကန့်ကြာ ရွေ့လျားသည်။",
                    "parts": [{"label": "i", "text": "၎င်း၏ velocity ကို ရှာပါ။"}],
                }
            }
            record = EXTRACTOR.build_cards([path], translation, grade=11)[0]
            markup = record["content"]["html"]
            self.assertEqual((record["grade"], record["chapter"], record["title"]), (11, "1", "Example 1"))
            self.assertIn("question-translation", markup)
            self.assertIn("(i)", markup)
            self.assertIn("2 m s-1", markup)
            self.assertIn("result-card", markup)
            self.assertNotIn("(None)", markup)
            self.assertNotIn("Ans:", markup)

    def test_unlabeled_solution_keeps_its_final_answer_label(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("Eg.1.Find the velocity.", False),
                ("Ans:", False),
                ("v = u + at", False),
                ("= 2 m s-1", False),
            ])
            record = EXTRACTOR.build_cards([path], {}, grade=11)[0]
            markup = record["content"]["html"]
            self.assertIn('<span>တွက်ချက်မှု</span><strong>2 m s-1</strong>', markup)
            self.assertNotIn("(None)", markup)

    def test_lettered_subquestions_keep_their_solution_labels(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("No.1.(a) Find velocity. (b) Find acceleration.", False),
                ("Ans:", False),
                ("(a) v = 2 m s-1", False),
                ("(b) a = 1 m s-2", False),
            ])
            translation = {
                "1": {
                    "statement": "",
                    "parts": [
                        {"label": "a", "text": "velocity ကို ရှာပါ။"},
                        {"label": "b", "text": "acceleration ကို ရှာပါ။"},
                    ],
                }
            }
            record = EXTRACTOR.build_cards([path], translation, grade=11)[0]
            markup = record["content"]["html"]
            self.assertIn('question-index">(a)', markup)
            self.assertIn('question-index">(b)', markup)
            self.assertIn("velocity ကို ရှာရန်", markup)
            self.assertIn("acceleration ကို ရှာရန်", markup)
            self.assertIn('<span>(a) velocity ကို ရှာရန်</span>', markup)
            self.assertIn('<span>(b) acceleration ကို ရှာရန်</span>', markup)

    def test_answers_are_split_and_linked_to_each_source_subquestion(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("Eg.1.(i) Find potential difference. (ii) Find work.", False),
                ("Ans:", False),
                ("Q = 5 C, r = 0.5 m", False),
                ("(i) Q = 5 C, r = 0.5 m", False),
                ("VAB = 90 - 45 = 45 V", False),
                ("(ii) q = 2 C, W = ?", False),
                ("W = VAB q", False),
                ("= 45 × 2 = 90 J", False),
            ])
            translation = {
                "1": {
                    "statement": "",
                    "parts": [
                        {"label": "i", "text": "potential difference ကို ရှာပါ။"},
                        {"label": "ii", "text": "work ကို ရှာပါ။"},
                    ],
                }
            }
            record = EXTRACTOR.build_cards([path], translation, grade=11)[0]
            markup = record["content"]["html"]
            self.assertEqual(markup.count('class="solution-step"'), 2)
            self.assertIn('<span class="step-number">i</span>', markup)
            self.assertIn('<span class="step-number">ii</span>', markup)
            self.assertIn("Q = 5 C, r = 0.5 m", markup)
            self.assertIn('<span>(i) potential difference ကို ရှာရန်</span><strong>45 V</strong>', markup)
            self.assertIn('<span>(ii) work ကို ရှာရန်</span><strong>90 J</strong>', markup)
            self.assertNotIn('<span>တြက္ချက်မှု</span><strong>0.5 m</strong>', markup)

    def test_inline_part_markers_and_repeated_solution_labels_keep_final_answers(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("No.1.Find the range and height.", False),
                ("Ans:", False),
                ("u = 20 m s-1, θ = 30°", False),
                ("(i) R = ? (ii) H = ?", False),
                ("(i)", False),
                ("R = 10 m", False),
                ("(i)", False),
                ("R = 35.35 m", False, True),
                ("(ii)", False),
                ("H = 5.10 m", False, True),
                ("1. unrelated question", False),
                ("(i) x = ?", False),
                ("(i)", False),
                ("x = 99", False, True),
            ])
            translation = {
                "1": {
                    "statement": "",
                    "parts": [
                        {"label": "i", "text": "range ကို ရှာပါ။"},
                        {"label": "ii", "text": "height ကို ရှာပါ။"},
                    ],
                }
            }
            records = EXTRACTOR.build_cards([path], translation, grade=11)
            record = records[0]
            markup = record["content"]["html"]
            result = markup.split('<section class="result-card">', 1)[1]
            self.assertEqual(result.count('class="result-row"'), 2)
            self.assertLess(result.index('(i)'), result.index('(ii)'))
            self.assertIn('<strong>35.35 m</strong>', result)
            self.assertIn('<strong>5.10 m</strong>', result)
            self.assertNotIn('<strong>10 m</strong>', result)
            self.assertNotIn("unrelated question", markup)
            self.assertNotIn("unmatched-answer-content", record.get("sourceWarnings", []))
            self.assertEqual(records[1]["title"], "No. 1")
            self.assertIn("unrelated question", records[1]["content"]["html"])
            self.assertIn("u = 20 m s-1, θ = 30°", markup)

    def test_inline_marker_slicing_preserves_native_mathml(self):
        source = '<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline"><mi>R</mi></math> = ?; <math xmlns="http://www.w3.org/1998/Math/MathML" display="inline"><mi>H</mi></math> = ?'
        text = "R = ?; H = ?"
        start = text.index("H")
        sliced = EXTRACTOR.paragraph_html_between_visible_offsets(source, 0, start)
        self.assertIn('xmlns="http://www.w3.org/1998/Math/MathML"', sliced)
        self.assertIn("<mi>R</mi>", sliced)
        self.assertNotIn("<mi>H</mi>", sliced)
        emphasis = EXTRACTOR.paragraph_html_between_visible_offsets(
            "<em><strong>prefix and content</strong></em>", 11, 18
        )
        self.assertEqual(emphasis, "<em><strong>content</strong></em>")

    def test_final_answer_keeps_multiple_values_requested_by_source(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "12.2 sol.docx"
            make_docx(path, [
                ("No.1.What are the mass numbers and atomic numbers? (i) ²⁰⁶₈₂Pb (ii) ²³⁵₉₂U", False),
                ("(i) ²⁰⁶₈₂Pb", False),
                ("Ans:", False),
                ("mass number", False),
                ("atomic number", False),
                ("(i)", False),
                ("82206Pb", False),
                ("206", False),
                ("82", False),
            ])
            record = EXTRACTOR.build_cards([path], {
                "1": {
                    "statement": "",
                    "parts": [
                        {"label": "i", "text": "first element"},
                        {"label": "ii", "text": "second element"},
                    ],
                }
            }, grade=11)[0]
            question = record["content"]["html"].split('<div class="problem-question">', 1)[1].split('</div><div class="problem-content">', 1)[0]
            result = record["content"]["html"].split('<section class="result-card">', 1)[1]
            self.assertIn('<span class="question-index">(i)</span>', question)
            self.assertIn('<span class="question-index">(ii)</span>', question)
            self.assertIn("Pb", question)
            self.assertIn("U", question)
            self.assertNotIn('class="given-list"', record["content"]["html"])
            self.assertIn("<strong>mass number: 206; atomic number: 82</strong>", result)

    def test_multiple_choice_options_are_not_treated_as_subquestions(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("No.1.Choose the correct answer.", False),
                ("(A) first option", False),
                ("(B) second option", False),
                ("Ans:", False),
                ("C.", False),
            ])
            record = EXTRACTOR.build_cards(
                [path], {"1": {"statement": "အဖြေမှန်ကို ရွေးပါ။", "parts": []}}, grade=11
            )[0]
            markup = record["content"]["html"]
            self.assertNotIn('class="question-index">(A)', markup)
            self.assertNotIn('class="question-index">(B)', markup)
            self.assertIn("(A) first option", markup)
            self.assertIn("(B) second option", markup)

    def test_does_not_render_empty_answer_disclosure(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [("No.1.State the principle.", False)])
            record = EXTRACTOR.build_cards([path], {}, grade=11)[0]
            markup = record["content"]["html"]
            self.assertIn("State the principle", markup)
            self.assertNotIn("<details>", markup)
            self.assertEqual(record["sourceWarnings"], ["no-text-answer"])

    def test_text_answer_survives_when_its_paragraph_also_has_an_image(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("Eg.1.Find the result.", False),
                ("Ans:", False),
                ("x = 2", True),
            ])
            record = EXTRACTOR.build_cards([path], {}, grade=11)[0]
            markup = record["content"]["html"]
            self.assertEqual(record["sourceWarnings"], ["answer-contains-image"])
            self.assertIn("x = 2", markup)
            self.assertIn("result-card", markup)
            self.assertNotIn("<img", markup)

    def test_image_only_answer_does_not_create_guessed_content(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "1.2 sol.docx"
            make_docx(path, [
                ("Eg.1.Find the result.", False),
                ("Ans:", True),
            ])
            record = EXTRACTOR.build_cards([path], {}, grade=11)[0]
            markup = record["content"]["html"]
            self.assertCountEqual(record["sourceWarnings"], ["answer-contains-image", "no-text-answer"])
            self.assertNotIn("result-card", markup)
            self.assertNotIn("<details>", markup)


if __name__ == "__main__":
    unittest.main()
