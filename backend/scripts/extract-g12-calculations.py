#!/usr/bin/env python3
"""Extract Grade 12 calculation cards from editable Word sources.

Pictures and picture text are deliberately omitted. Native Word equations are
converted to MathML so their original structure (fractions, powers, roots, etc.)
survives the import into the customer app.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile

from lxml import etree


W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
M = "http://schemas.openxmlformats.org/officeDocument/2006/math"
MATHML = "http://www.w3.org/1998/Math/MathML"
NS = {"w": W, "m": M}
LABEL = re.compile(r"(?:Eg\.?|No\.?|Rev\.?)\s*(\d+)\.?\s*", re.ASCII)
CHAPTER = re.compile(r"^Chapter\s+(\d+)\s*$")
TAG_SKIP = {
    "oMathParaPr", "oMathParaPrChange", "rPr", "ctrlPr", "fPr", "sSupPr",
    "sSubPr", "sSubSupPr", "radPr", "dPr", "funcPr", "accPr", "naryPr",
    "barPr", "groupChrPr", "limLowPr", "limUppPr", "eqArrPr", "mPr",
}
PROP_TAGS = {"rPr", "ctrlPr", "fPr", "sSupPr", "sSubPr", "sSubSupPr", "radPr", "dPr", "funcPr", "accPr", "naryPr", "barPr", "groupChrPr", "limLowPr", "limUppPr", "eqArrPr", "mPr"}
IMAGE_TAGS = {f"{{{W}}}drawing", f"{{{W}}}pict", f"{{{W}}}object"}
SUPPLEMENTAL_SOLUTIONS = {
    ("13", "Review Exercise 3"): """
<h4 class="solution-heading">အဆင့်လိုက် ဖြေရှင်းချက်</h4>
<div class="solution-steps">
  <article class="solution-step">
    <span class="step-number">1</span>
    <h4>Half-life အရေအတွက်ကို ရှာရန်</h4>
    <p>Activity သည် မူလတန်ဖိုး၏ 1/8 ဖြစ်သွားရန် half-life သုံးကြိမ် ကြာသည်။</p>
    <div class="equation-lines">
      <div class="equation">1/8 = (1/2)<sup>3</sup></div>
      <div class="equation">n = 3</div>
    </div>
  </article>
  <article class="solution-step">
    <span class="step-number">2</span>
    <h4>ကြာချိန်ကို ရှာရန်</h4>
    <div class="equation-lines">
      <div class="equation">t = nT<sub>1/2</sub></div>
      <div class="equation">t = 3 × 5.25 = <strong>15.75 years</strong></div>
    </div>
  </article>
</div>
<section class="result-card">
  <h4>အဖြေ</h4>
  <div class="result-row"><span>Time required</span><strong>15.75 years</strong></div>
</section>
""",
}


def local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def children(node, names=None):
    return [child for child in node if names is None or local(child.tag) in names]


def mtext(node) -> str:
    return "".join(node.xpath(".//m:t/text()", namespaces=NS))


def token(text: str, bold=False) -> str:
    value = html.escape(text, quote=False)
    stripped = text.strip()
    operators = set("=+-−×·⋅÷/()[]{}<>≤≥≈≠±∝∴∵,:;|!′°")
    if stripped and all(ch in operators for ch in stripped):
        tag = "mo"
    elif stripped and re.fullmatch(r"[0-9.,]+", stripped):
        tag = "mn"
    elif any(ch.isspace() for ch in text):
        tag = "mtext"
    else:
        tag = "mi"
    attr = ' mathvariant="bold"' if bold else ""
    return f"<{tag}{attr}>{value}</{tag}>"


def mchildren(node, exclude=PROP_TAGS) -> str:
    return "".join(math(node_child) for node_child in node if local(node_child.tag) not in exclude)


def math(node) -> str:
    name = local(node.tag)
    if name in PROP_TAGS or name.endswith("Pr") or name.endswith("PrChange"):
        return ""
    if name in {"oMath", "oMathPara"}:
        display = "block" if name == "oMathPara" else "inline"
        return f'<math xmlns="{MATHML}" display="{display}"><mrow>{mchildren(node)}</mrow></math>'
    if name == "r":
        value = mtext(node)
        if not value:
            return ""
        bold = bool(node.xpath("./m:rPr/m:sty[@m:val='b']", namespaces=NS))
        return token(value, bold)
    if name == "f":
        numerator = node.find(f"{{{M}}}num")
        denominator = node.find(f"{{{M}}}den")
        return f"<mfrac><mrow>{mchildren(numerator) if numerator is not None else ''}</mrow><mrow>{mchildren(denominator) if denominator is not None else ''}</mrow></mfrac>"
    if name in {"sSup", "sSub", "sSubSup"}:
        base = node.find(f"{{{M}}}e")
        sup = node.find(f"{{{M}}}sup")
        sub = node.find(f"{{{M}}}sub")
        args = [f"<mrow>{mchildren(base) if base is not None else ''}</mrow>"]
        if name == "sSub": args.append(f"<mrow>{mchildren(sub) if sub is not None else ''}</mrow>")
        elif name == "sSup": args.append(f"<mrow>{mchildren(sup) if sup is not None else ''}</mrow>")
        else:
            args.extend([f"<mrow>{mchildren(sub) if sub is not None else ''}</mrow>", f"<mrow>{mchildren(sup) if sup is not None else ''}</mrow>"])
        tag = {"sSup":"msup", "sSub":"msub", "sSubSup":"msubsup"}[name]
        return f"<{tag}>{''.join(args)}</{tag}>"
    if name == "rad":
        degree, expression = node.find(f"{{{M}}}deg"), node.find(f"{{{M}}}e")
        body = f"<mrow>{mchildren(expression) if expression is not None else ''}</mrow>"
        hidden = node.xpath("./m:radPr/m:degHide[@m:val='1']", namespaces=NS)
        if degree is None or hidden:
            return f"<msqrt>{body}</msqrt>"
        return f"<mroot>{body}<mrow>{mchildren(degree)}</mrow></mroot>"
    if name == "d":
        props = node.find(f"{{{M}}}dPr")
        begin = props.xpath("string(./m:begChr/@m:val)", namespaces=NS) if props is not None else "("
        end = props.xpath("string(./m:endChr/@m:val)", namespaces=NS) if props is not None else ")"
        inner = "".join(math(ch) for ch in node if local(ch.tag) not in PROP_TAGS)
        return f"<mrow><mo stretchy=\"true\">{html.escape(begin or '(', quote=False)}</mo>{inner}<mo stretchy=\"true\">{html.escape(end or ')', quote=False)}</mo></mrow>"
    if name == "func":
        fname, arg = node.find(f"{{{M}}}funcName"), node.find(f"{{{M}}}e")
        return f"<mrow>{mchildren(fname) if fname is not None else ''}{mchildren(arg) if arg is not None else ''}</mrow>"
    if name in {"acc", "bar", "groupChr"}:
        expr = node.find(f"{{{M}}}e")
        props = node.find(f"{{{M}}}{name}Pr")
        char = props.xpath("string(./m:chr/@m:val)", namespaces=NS) if props is not None else ""
        char = char or ("¯" if name == "bar" else "→")
        tag = "munder" if name == "bar" else "mover"
        return f"<{tag} accent=\"true\"><mrow>{mchildren(expr) if expr is not None else ''}</mrow><mo>{html.escape(char, quote=False)}</mo></{tag}>"
    if name == "nary":
        props = node.find(f"{{{M}}}naryPr")
        char = props.xpath("string(./m:chr/@m:val)", namespaces=NS) if props is not None else "∑"
        sub, sup, expr = (node.find(f"{{{M}}}{x}") for x in ("sub", "sup", "e"))
        body = f"<mo>{html.escape(char or '∑', quote=False)}</mo>"
        if sub is not None and sup is not None:
            body = f"<munderover>{body}<mrow>{mchildren(sub)}</mrow><mrow>{mchildren(sup)}</mrow></munderover>"
        elif sub is not None:
            body = f"<munder>{body}<mrow>{mchildren(sub)}</mrow></munder>"
        elif sup is not None:
            body = f"<mover>{body}<mrow>{mchildren(sup)}</mrow></mover>"
        return f"<mrow>{body}{mchildren(expr) if expr is not None else ''}</mrow>"
    if name in {"limLow", "limUpp"}:
        expr, lim = node.find(f"{{{M}}}e"), node.find(f"{{{M}}}lim")
        tag = "munder" if name == "limLow" else "mover"
        return f"<{tag}><mrow>{mchildren(expr) if expr is not None else ''}</mrow><mrow>{mchildren(lim) if lim is not None else ''}</mrow></{tag}>"
    if name == "eqArr":
        rows = []
        for row in node.findall(f"{{{M}}}e"):
            rows.append(f"<mtr><mtd><mrow>{mchildren(row)}</mrow></mtd></mtr>")
        return f"<mtable>{''.join(rows)}</mtable>"
    if name == "matrix":
        rows=[]
        for row in node.findall(f"{{{M}}}mr"):
            cells=[f"<mtd><mrow>{mchildren(cell)}</mrow></mtd>" for cell in row.findall(f"{{{M}}}e")]
            rows.append(f"<mtr>{''.join(cells)}</mtr>")
        return f"<mtable>{''.join(rows)}</mtable>"
    if name in {"box", "borderBox", "phant", "argPr", "aln", "brk", "ctrlPr"}:
        return mchildren(node)
    if name in {"num", "den", "e", "sub", "sup", "deg", "funcName", "mr", "groupChrPr"}:
        return mchildren(node)
    if name in {"sym"}:
        char = node.get(f"{{{M}}}char", "")
        try: char = chr(int(char,16)) if char else ""
        except ValueError: pass
        return token(char or mtext(node))
    if name in {"t"}:
        return token(node.text or "")
    # Keep any unhandled math construct's readable text/children in order.
    return mchildren(node)


def visible_text(paragraph) -> str:
    parts=[]
    for node in paragraph.iter():
        if node.tag in IMAGE_TAGS: continue
        if local(node.tag) in {"t"} and node.text:
            if any(parent.tag in IMAGE_TAGS for parent in node.iterancestors()): continue
            parts.append(node.text)
        elif node.tag == f"{{{W}}}tab": parts.append("\t")
        elif node.tag == f"{{{W}}}br": parts.append("\n")
    return "".join(parts).strip()


def serialize(node, skip_chars: list[int]) -> str:
    tag = node.tag
    name = local(tag)
    if tag in IMAGE_TAGS or tag in {f"{{{W}}}sectPr"} or name in {"pPr", "rPr", *PROP_TAGS}:
        return ""
    if tag == f"{{{M}}}oMath" or tag == f"{{{M}}}oMathPara":
        return math(node)
    if tag == f"{{{W}}}t" or tag == f"{{{M}}}t":
        value = node.text or ""
        n = min(skip_chars[0], len(value))
        skip_chars[0] -= n
        return html.escape(value[n:], quote=False)
    if tag == f"{{{W}}}tab":
        if skip_chars[0]: skip_chars[0]-=1; return ""
        return "&emsp;"
    if tag == f"{{{W}}}br":
        if skip_chars[0]: skip_chars[0]-=1; return ""
        return "<br>"
    content = "".join(serialize(child, skip_chars) for child in node)
    if tag == f"{{{W}}}r":
        props = node.find(f"{{{W}}}rPr")
        if props is None: return content
        if not content: return ""
        if props.find(f"{{{W}}}b") is not None: content = f"<strong>{content}</strong>"
        if props.find(f"{{{W}}}i") is not None: content = f"<em>{content}</em>"
        vert = props.find(f"{{{W}}}vertAlign")
        if vert is not None:
            align = vert.get(f"{{{W}}}val")
            if align == "superscript": content=f"<sup>{content}</sup>"
            elif align == "subscript": content=f"<sub>{content}</sub>"
        return content
    return content


def paragraph_html(paragraph, skip=0) -> str:
    remaining=[skip]
    return "".join(serialize(child, remaining) for child in paragraph)


def record_label(text: str):
    # A few source headings follow text embedded in a diagram/table. Match the
    # capitalized source label and discard everything before it as figure text.
    match=LABEL.search(text)
    if not match: return None
    prefix=text[:match.start()]
    if prefix and (re.search(r"\s",prefix) or re.search(r"[^A-Za-z0-9]",prefix)):
        return None
    kind="Eg" if text[match.start():].startswith("Eg") else "Rev" if text[match.start():].startswith("Rev") else "No"
    number=match.group(1)
    title={"Eg":f"Example {number}","Rev":f"Review Exercise {number}","No":f"No. {number}"}[kind]
    return title, match.start()+len(match.group(0)), match.start()


def paragraph_has_picture_content(paragraph) -> bool:
    return bool(paragraph.xpath(".//w:drawing|.//w:pict|.//w:object", namespaces=NS))


def paragraph_plain(paragraph) -> str:
    return visible_text(paragraph)


def parts_markup(text: str, markup: str, css_class: str, prefix_pattern: str) -> str:
    match=re.match(prefix_pattern,text,re.I)
    if not match: return f'<p class="{css_class}">{markup}</p>'
    skip=len(match.group(0))
    tail=paragraph_html_from_visible_offset(markup, skip)
    return f'<div class="numbered-question"><span class="question-index">{html.escape(match.group(1))}</span><span>{tail}</span></div>'


def paragraph_html_from_visible_offset(markup: str, offset: int) -> str:
    # Label and part markers in this source are plain Word text. This fallback
    # is used only for strings that already came through the serializer.
    remaining=offset
    out=[]; in_tag=False; pos=0
    while pos<len(markup) and remaining:
        ch=markup[pos]
        if ch=="<": in_tag=True; out.append(ch); pos+=1; continue
        if ch==">" and in_tag: in_tag=False; out.append(ch); pos+=1; continue
        if in_tag: out.append(ch); pos+=1; continue
        if ch=="&":
            end=markup.find(";",pos)
            if end!=-1:
                visible=html.unescape(markup[pos:end+1]); size=len(visible)
                if remaining>=size: remaining-=size; pos=end+1; continue
        remaining-=1; pos+=1
    return "".join(out)+markup[pos:]


def build_cards(files: list[Path], translations: dict[str, str]):
    records=[]
    for file in files:
        with ZipFile(file) as archive:
            root=etree.fromstring(archive.read("word/document.xml"))
        chapter=None; current=None
        for paragraph in root.xpath(".//w:body//w:p", namespaces=NS):
            raw=paragraph_plain(paragraph)
            chapter_match=CHAPTER.match(raw)
            if chapter_match:
                if current: records.append(current)
                chapter=int(chapter_match.group(1)); current=None
                continue
            label=record_label(raw)
            if label:
                if current: records.append(current)
                title, end, start=label
                # Strip figure-embedded text preceding the problem label and
                # omit the label itself from the prompt.
                current={"grade":12,"category":"calculations","chapter":str(chapter),"title":title,"sortOrder":0,"_question":[],"_answer":[],"_answered":False}
                q_html=paragraph_html(paragraph, end)
                if html.unescape(re.sub(r"<[^>]*>","",q_html)).strip(): current["_question"].append((raw[end:].strip(),f"<p>{q_html}</p>"))
                continue
            if current is None or not raw: continue
            answer_match=re.match(r"^Ans\s*:\s*",raw)
            if answer_match:
                current["_answered"]=True
                remaining=paragraph_html(paragraph,len(answer_match.group(0)))
                if html.unescape(re.sub(r"<[^>]*>","",remaining)).strip(): current["_answer"].append((raw[answer_match.end():].strip(),remaining))
            elif current["chapter"]=="7" and current["title"]=="No. 11" and raw=="Objective lens":
                current["_answered"]=True
                current["_answer"].append((raw,paragraph_html(paragraph)))
            elif current["_answered"]:
                current["_answer"].append((raw,paragraph_html(paragraph)))
            else:
                match=re.match(r"^\((i{1,3}|iv|v|vi{0,3}|ix|x|\d+)\)\s*",raw,re.I)
                if match:
                    content=paragraph_html(paragraph,len(match.group(0)))
                    current["_question"].append((raw, f'<div class="numbered-question"><span class="question-index">({html.escape(match.group(1))})</span><span>{content}</span></div>'))
                else:
                    current["_question"].append((raw, f'<p>{paragraph_html(paragraph)}</p>'))
        if current: records.append(current)
    # Drop empty/source art-only records; keep the count check strict so the
    # importer cannot silently lose a problem.
    for order, record in enumerate(records,1):
        record["sortOrder"]=order
        question="".join(markup for _,markup in record.pop("_question"))
        answer_lines=record.pop("_answer")
        record.pop("_answered",None)
        given=[]; find=[]; steps=[]
        first_find=next((i for i,(text,_) in enumerate(answer_lines) if "?" in text),None)
        if first_find is not None:
            given=[markup for _,markup in answer_lines[:first_find]]
            tail=answer_lines[first_find:]
            find_count=0
            while find_count<len(tail) and "?" in tail[find_count][0]:
                find.append(tail[find_count][1]); find_count+=1
            steps=[markup for _,markup in tail[find_count:]]
        else:
            steps=[markup for _,markup in answer_lines]
        title=record["title"]
        details=['<article class="problem-card g12-calculation-card">',f'<div class="problem-number"><span>{html.escape(title)}</span></div>',f'<div class="problem-question">{question}</div>','<div class="problem-content"><details><summary>အဖြေနှင့် တွက်နည်းကြည့်ရန် နှိပ်ပါ</summary><div class="answer-content">']
        translation=translations.get(str(record["sortOrder"]),"").strip()
        translated_parts=[]
        if translation:
            part_matches=list(re.finditer(r'\((i{1,3}|iv|v|vi{0,3}|ix|x)\)\s*(.*?)(?=\s*\((?:i{1,3}|iv|v|vi{0,3}|ix|x)\)\s*|$)',translation,re.I))
            statement=translation[:part_matches[0].start()].strip() if part_matches else translation
            details.append('<section class="question-translation"><h4>မေးခွန်းဘာသာပြန်</h4>')
            if statement: details.append(f'<p class="answer-translation">{html.escape(statement)}</p>')
            if part_matches:
                details.append('<div class="answer-questions">')
                for match in part_matches:
                    part_label=match.group(1).lower(); part_text=match.group(2).strip()
                    translated_parts.append((part_label,part_text))
                    details.append(f'<div class="numbered-question"><span class="question-index">({part_label})</span><span>{html.escape(part_text)}</span></div>')
                details.append('</div>')
            details.append('</section>')
        if not answer_lines:
            supplemental=SUPPLEMENTAL_SOLUTIONS.get((str(record["chapter"]),title))
            if supplemental: details.append(supplemental)
        if given or find:
            details.append('<h4 class="solution-heading">ပေးထားချက်နှင့် ရှာရန်</h4><section class="given-list">')
            if given: details.append('<div class="given-values">'+''.join(f'<div>{line}</div>' for line in given)+'</div>')
            if find: details.append('<div class="find-values">'+''.join(f'<div>{line}</div>' for line in find)+'</div>')
            details.append('</section>')
        if steps:
            details.append('<h4 class="solution-heading">အဆင့်လိုက် ဖြေရှင်းချက်</h4><div class="solution-steps">')
            blocks=[]; block_label=None; block_lines=[]
            for text,line in steps:
                marker=re.match(r'^\s*\((i{1,3}|iv|v|vi{0,3}|ix|x)\)\s*(.*)$',text,re.I)
                if marker:
                    if block_lines: blocks.append((block_label,block_lines))
                    block_label=marker.group(1).lower(); block_lines=[]
                    remainder=marker.group(2).strip()
                    if remainder:
                        offset=len(text)-len(text.lstrip())+len(marker.group(0))-len(marker.group(2))
                        block_lines.append((remainder,paragraph_html_from_visible_offset(line,offset)))
                    continue
                block_lines.append((text,line))
            if block_lines: blocks.append((block_label,block_lines))
            if not blocks: blocks=[(None,steps)]
            final_answers=[]
            for label,lines in blocks:
                badge=label or '•'
                translated_part=next((text for part,text in translated_parts if part==label),"")
                heading=translated_part or (f'မေးခွန်း ({label}) ကို ဖြေရှင်းရန်' if label else 'တွက်ချက်မှု')
                heading=re.sub(r'[?？.\u104b]+\s*$','',heading)
                heading=re.sub(r'\s*(ကို\s*)?(ရှာ|တွက်|ဖော်ပြ)ပါ$','ကို ရှာရန်',heading)
                details.append(f'<article class="solution-step"><span class="step-number">{html.escape(badge)}</span><h4>{heading}</h4><div class="equation-lines">')
                grouped=[]; j=0
                while j<len(lines):
                    if j+2<len(lines) and lines[j+1][0].strip()=='=':
                        grouped.append(lines[j][1]+' = '+lines[j+2][1]); j+=3
                    elif lines[j][0].strip()=='=' and j+1<len(lines):
                        grouped.append('= '+lines[j+1][1]); j+=2
                    else:
                        grouped.append(lines[j][1]); j+=1
                for line in grouped: details.append(f'<div class="equation">{line}</div>')
                last_answer=next((line for _,line in reversed(lines) if '<strong>' in line or 'mathvariant="bold"' in line),None)
                if last_answer:
                    answer_value=last_answer[last_answer.index('<strong>'):] if '<strong>' in last_answer else last_answer
                    answer_value=re.sub(r'</?strong>','',answer_value)
                    final_answers.append((label,heading,answer_value))
                elif lines:
                    # Preserve an unbolded source conclusion (common in short
                    # explanations and logic questions) as the answer panel.
                    final_answers.append((label,heading,lines[-1][1]))
                details.append('</div></article>')
            details.append('</div>')
            if final_answers:
                details.append('<section class="result-card"><h4>အဖြေ</h4>')
                for label,heading,line in final_answers:
                    details.append(f'<div class="result-row"><span>({label}) {html.escape(heading)}</span><strong>{line}</strong></div>')
                details.append('</section>')
        details.append('</div></details></div></article>')
        record["content"]={"html":"".join(details)}
    return records


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--docx",action="append",required=True,help="DOCX source; pass twice, in order")
    parser.add_argument("--output",required=True)
    parser.add_argument("--translations",help="JSON object keyed by source order, with Burmese question translations")
    parser.add_argument("--expected",type=int,default=225)
    args=parser.parse_args()
    files=[Path(name) for name in args.docx]
    for file in files:
        if not file.is_file(): parser.error(f"Source file not found: {file}")
    translations=json.loads(Path(args.translations).read_text()) if args.translations else {}
    records=build_cards(files,translations)
    if len(records)!=args.expected:
        print(f"Expected {args.expected} calculation cards, extracted {len(records)}.",file=sys.stderr)
        raise SystemExit(2)
    by_chapter={}
    for record in records: by_chapter[record["chapter"]]=by_chapter.get(record["chapter"],0)+1
    if sorted(by_chapter,key=int)!=[str(i) for i in range(1,14)]:
        raise SystemExit(f"Unexpected chapter set: {sorted(by_chapter)}")
    Path(args.output).write_text(json.dumps(records,ensure_ascii=False,indent=2)+"\n")
    print(f"Wrote {len(records)} records: {by_chapter}")


if __name__=="__main__": main()
