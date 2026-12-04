#!/usr/bin/env python3
"""Extract calculation cards from editable Word sources.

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
SUBQUESTION_LABEL = r"(?:(?i:i{1,3}|iv|v|vi{0,3}|ix|x)|[A-Za-z]|\d+)"
TAG_SKIP = {
    "oMathParaPr", "oMathParaPrChange", "rPr", "ctrlPr", "fPr", "sSupPr",
    "sSubPr", "sSubSupPr", "radPr", "dPr", "funcPr", "accPr", "naryPr",
    "barPr", "groupChrPr", "limLowPr", "limUppPr", "eqArrPr", "mPr",
}
PROP_TAGS = {"rPr", "ctrlPr", "fPr", "sSupPr", "sSubPr", "sSubSupPr", "radPr", "dPr", "funcPr", "accPr", "naryPr", "barPr", "groupChrPr", "limLowPr", "limUppPr", "eqArrPr", "mPr"}
IMAGE_TAGS = {f"{{{W}}}drawing", f"{{{W}}}pict", f"{{{W}}}object"}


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
    if not match:
        match=re.match(r"^\s*(\d+)\.\s+",text)
        if not match: return None
        number=match.group(1)
        return f"No. {number}",match.end(),0
    prefix=text[:match.start()]
    if prefix and (re.search(r"\s",prefix) or re.search(r"[^A-Za-z0-9]",prefix)):
        return None
    kind="Eg" if text[match.start():].startswith("Eg") else "Rev" if text[match.start():].startswith("Rev") else "No"
    number=match.group(1)
    title={"Eg":f"Example {number}","Rev":f"Review Exercise {number}","No":f"No. {number}"}[kind]
    return title, match.start()+len(match.group(0)), match.start()


def paragraph_has_picture_content(paragraph) -> bool:
    return bool(paragraph.xpath(".//w:drawing|.//w:pict|.//w:object", namespaces=NS))


def split_answer_sections(answer_lines, translated_labels):
    sections=[]
    current_label=None
    current_lines=[]
    marker_pattern=re.compile(rf"\(({SUBQUESTION_LABEL})\)\s*")
    for text,line in answer_lines:
        if re.match(r"^\s*\d+\.\s+",text):
            if current_lines or current_label is not None:
                sections.append((current_label,current_lines))
            current_label=None
            current_lines=[(text,line)]
            continue
        markers=[]
        for marker in marker_pattern.finditer(text):
            label=marker.group(1)
            normalized=label.lower()
            is_part=is_subquestion_label(label,marker.start(),translated_labels)
            if is_part: markers.append((marker,normalized))
        if not markers:
            current_lines.append((text,line))
            continue
        rendered_text=visible_markup_text(line)
        mapped_markers=[]
        search_from=0
        for marker,normalized in markers:
            marker_text=f"({marker.group(1)})"
            marker_start=rendered_text.find(marker_text,search_from)
            if marker_start<0: marker_start=marker.start()
            marker_end=marker_start+len(marker_text)
            mapped_markers.append((marker_start,marker_end,normalized,marker.group(1)))
            search_from=marker_end
        prefix=rendered_text[:mapped_markers[0][0]]
        if prefix.strip():
            start=len(prefix)-len(prefix.lstrip())
            end=len(prefix.rstrip())
            current_lines.append((prefix.strip(),paragraph_html_between_visible_offsets(line,start,end)))
        for index,(marker_start,marker_end,normalized,original_label) in enumerate(mapped_markers):
            if current_lines or current_label is not None:
                sections.append((current_label,current_lines))
            current_label=normalized
            current_lines=[]
            start=marker_end
            end=mapped_markers[index+1][0] if index+1<len(mapped_markers) else len(rendered_text)
            while start<end and rendered_text[start].isspace(): start+=1
            while end>start and rendered_text[end-1].isspace(): end-=1
            remainder=rendered_text[start:end]
            if remainder:
                current_lines.append((remainder,paragraph_html_between_visible_offsets(line,start,end)))
    if current_lines or current_label is not None:
        sections.append((current_label,current_lines))
    return sections or ([(None,answer_lines)] if answer_lines else [])


def is_subquestion_label(label, position, translated_labels):
    normalized=label.lower()
    roman_pattern=re.compile(r"(?i:i{1,3}|iv|v|vi{0,3}|ix|x)")
    return normalized in translated_labels or (position==0 and
        (bool(roman_pattern.fullmatch(label)) or label.islower() or label.isdigit()))


def paragraph_plain(paragraph) -> str:
    return visible_text(paragraph)


def parts_markup(text: str, markup: str, css_class: str, prefix_pattern: str) -> str:
    match=re.match(prefix_pattern,text,re.I)
    if not match: return f'<p class="{css_class}">{markup}</p>'
    skip=len(match.group(0))
    tail=paragraph_html_from_visible_offset(markup, skip)
    return f'<div class="numbered-question"><span class="question-index">{html.escape(match.group(1))}</span><span>{tail}</span></div>'


def question_line_with_inline_parts(text: str, markup: str, translated_labels) -> str:
    if not markup.startswith("<p>") or not markup.endswith("</p>"):
        return markup
    body=markup[3:-4]
    marker_pattern=re.compile(rf"\(({SUBQUESTION_LABEL})\)\s*")
    markers=[match for match in marker_pattern.finditer(text)
        if is_subquestion_label(match.group(1),match.start(),translated_labels)]
    if not markers: return markup
    rendered_text=visible_markup_text(body)
    mapped_markers=[]
    search_from=0
    for marker in markers:
        marker_text=f"({marker.group(1)})"
        marker_start=rendered_text.find(marker_text,search_from)
        if marker_start<0: marker_start=marker.start()
        marker_end=marker_start+len(marker_text)
        mapped_markers.append((marker_start,marker_end,marker.group(1)))
        search_from=marker_end
    output=[]
    prefix=rendered_text[:mapped_markers[0][0]]
    if prefix.strip():
        start=len(prefix)-len(prefix.lstrip())
        end=len(prefix.rstrip())
        output.append(f'<p>{paragraph_html_between_visible_offsets(body,start,end)}</p>')
    for index,(marker_start,marker_end,label) in enumerate(mapped_markers):
        start=marker_end
        end=mapped_markers[index+1][0] if index+1<len(mapped_markers) else len(rendered_text)
        while start<end and rendered_text[start].isspace(): start+=1
        while end>start and rendered_text[end-1].isspace(): end-=1
        tail=paragraph_html_between_visible_offsets(body,start,end)
        output.append(f'<div class="numbered-question"><span class="question-index">({html.escape(label)})</span><span>{tail}</span></div>')
    return "".join(output)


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


def paragraph_html_between_visible_offsets(markup: str, start: int, end: int) -> str:
    tokens=re.findall(r"<[^>]*>|&[^;]+;|.",markup,re.S)
    active_tags=[]
    selected_tags=[]
    output=[]
    visible_position=0
    selecting=False
    for token in tokens:
        if token.startswith("<"):
            closing=re.match(r"</\s*([\w:.-]+)",token)
            opening=re.match(r"<\s*([\w:.-]+)",token)
            if closing:
                tag=closing.group(1).lower()
                selected_index=next((i for i in range(len(selected_tags)-1,-1,-1) if selected_tags[i][0]==tag),None)
                if selecting and selected_index is not None:
                    output.append(token)
                    selected_tags=selected_tags[:selected_index]
                active_index=next((i for i in range(len(active_tags)-1,-1,-1) if active_tags[i][0]==tag),None)
                if active_index is not None:
                    active_tags=active_tags[:active_index]
            elif opening:
                tag=opening.group(1).lower()
                if start<=visible_position<end:
                    if not selecting:
                        output.extend(opening_tag for _,opening_tag in active_tags)
                        selected_tags=active_tags.copy()
                        selecting=True
                    output.append(token)
                    if not token.rstrip().endswith("/>"):
                        selected_tags.append((tag,token))
                if not token.rstrip().endswith("/>"):
                    active_tags.append((tag,token))
            elif selecting:
                output.append(token)
            continue
        decoded=html.unescape(token)
        length=len(decoded)
        overlap_start=max(start,visible_position)
        overlap_end=min(end,visible_position+length)
        if overlap_start<overlap_end:
            if not selecting:
                output.extend(opening_tag for _,opening_tag in active_tags)
                selected_tags=active_tags.copy()
                selecting=True
            if overlap_start==visible_position and overlap_end==visible_position+length:
                output.append(token)
            else:
                output.append(html.escape(decoded[overlap_start-visible_position:overlap_end-visible_position]))
        visible_position+=length
    output.extend(f"</{name}>" for name,_ in reversed(selected_tags))
    return "".join(output)


def visible_markup_text(markup: str) -> str:
    return html.unescape(re.sub(r"<[^>]*>","",markup))


def is_source_given_section(lines) -> bool:
    if not lines: return False
    for text,_ in lines:
        if "?" in text or not re.search(r"(?<![A-Za-z])\d",text): return False
        if not re.search(r"=",text) or re.search(r"\b(?:by|eq\.?|constant)\b|∝|…|\.{3}",text,re.I): return False
    return True


def has_final_source_answer(lines) -> bool:
    if not lines: return False
    requested_variables=set()
    unresolved_indexes=[]
    for line_index,(text,_) in enumerate(lines):
        for match in re.finditer(r"([A-Za-zα-ωΑ-Ωϕφ]+(?:\s*\d+)?[′']?)\s*=\s*\?", text):
            requested_variables.add(re.sub(r"[^A-Za-zα-ωΑ-Ωϕφ0-9′']", "", match.group(1)).lower())
            unresolved_indexes.append(line_index)
    active_variable=""
    for text,_ in lines:
        if "=" in text and not text.lstrip().startswith("="):
            active_variable=re.sub(r"[^A-Za-zα-ωΑ-Ωϕφ0-9′']", "", text.split("=",1)[0]).lower()
        elif re.fullmatch(r"\s*[A-Za-zα-ωΑ-Ωϕφ][A-Za-zα-ωΑ-Ωϕφ0-9′']*\s*", text):
            active_variable=re.sub(r"[^A-Za-zα-ωΑ-Ωϕφ0-9′']", "", text).lower()
    if requested_variables:
        if unresolved_indexes and max(unresolved_indexes)>=len(lines)-1:
            return False
        if not active_variable or active_variable not in requested_variables:
            return False
    for _,markup in reversed(lines):
        if "<strong>" in markup or "mathvariant=\"bold\"" in markup:
            value=html.unescape(re.sub(r"<[^>]*>","",markup)).strip()
            return bool(value) and not re.fullmatch(r"[.…\s]*",value)
    if len(lines)>=2 and all(re.fullmatch(r"\s*[+-]?\d+(?:\.\d+)?\s*",text) for text,_ in lines[-2:]):
        return True
    text=lines[-1][0]
    return bool(re.search(r"\d",text) and re.search(r"(?:\b(?:m|s|N|V|C|kg|Hz|J|A|W|Pa|K)\b|°|Ω)",text))


def group_solution_lines(lines):
    grouped=[]
    index=0
    while index<len(lines):
        if index+2<len(lines) and lines[index+1][0].strip()=="=":
            grouped.append(lines[index][1]+" = "+lines[index+2][1])
            index+=3
            continue
        if index+1<len(lines):
            next_markup=lines[index+1][1]
            next_text=visible_markup_text(next_markup)
            equals_index=next_text.find("=")
            if equals_index>=0 and not next_text[:equals_index].strip():
                left_text=visible_markup_text(lines[index][1]).strip()
                if left_text and "=" not in left_text and not left_text.endswith((".", "?", "!", ":")):
                    right_start=equals_index+1
                    while right_start<len(next_text) and next_text[right_start].isspace():
                        right_start+=1
                    right=paragraph_html_between_visible_offsets(next_markup,right_start,len(next_text))
                    grouped.append(lines[index][1]+" = "+right)
                    index+=2
                    continue
        if lines[index][0].strip()=="=" and index+1<len(lines):
            grouped.append("= "+lines[index+1][1])
            index+=2
        else:
            grouped.append(lines[index][1])
            index+=1
    return grouped


def is_short_answer(given_sections, solution_sections) -> bool:
    if given_sections or not solution_sections:
        return False
    calculated_value=re.compile(r"=\s*[+-]?\s*\d|[×÷]|\b\d+(?:\.\d+)?\s*[+*/−-]\s*\d",re.I)
    numeric_result=re.compile(r"\s*[+-]?\d+(?:\.\d+)?(?:\s*(?:π|pi))?\s+(?:m|s|N|V|C|kg|Hz|J|A|W|Pa|K|rad|years?)\b",re.I)
    return all(
        not calculated_value.search(text)
        and not numeric_result.fullmatch(text)
        and not re.fullmatch(r"\s*[+-]?\d+(?:\.\d+)?\s*",text)
        for section in solution_sections
        for text,markup in section["steps"]
    )


def build_cards(files: list[Path], translations: dict[str, str], grade: int = 12):
    records=[]
    for file in files:
        with ZipFile(file) as archive:
            root=etree.fromstring(archive.read("word/document.xml"))
        filename_chapter=re.match(r"^(\d+)\.2\s*sol\.docx$",file.name,re.I)
        chapter=int(filename_chapter.group(1)) if filename_chapter else None
        current=None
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
                current={"grade":grade,"category":"calculations","chapter":str(chapter),"title":title,"sortOrder":0,"_question":[],"_answer":[],"_answered":False,"_question_image":paragraph_has_picture_content(paragraph),"_answer_image":False}
                q_html=paragraph_html(paragraph, end)
                if html.unescape(re.sub(r"<[^>]*>","",q_html)).strip(): current["_question"].append((raw[end:].strip(),f"<p>{q_html}</p>"))
                continue
            if current is None: continue
            answer_match=re.match(r"^Ans\s*:\s*",raw)
            if paragraph_has_picture_content(paragraph):
                image_key="_answer_image" if current["_answered"] or answer_match else "_question_image"
                current[image_key]=True
            if not raw: continue
            if answer_match:
                current["_answered"]=True
                remaining=paragraph_html(paragraph,len(answer_match.group(0)))
                if html.unescape(re.sub(r"<[^>]*>","",remaining)).strip(): current["_answer"].append((raw[answer_match.end():].strip(),remaining))
            elif current["_answered"]:
                current["_answer"].append((raw,paragraph_html(paragraph)))
            else:
                current["_question"].append((raw,f"<p>{paragraph_html(paragraph)}</p>"))
        if current: records.append(current)
    # Drop empty/source art-only records; keep the count check strict so the
    # importer cannot silently lose a problem.
    for order, record in enumerate(records,1):
        record["sortOrder"]=order
        question_lines=record.pop("_question")
        answer_lines=record.pop("_answer")
        record.pop("_answered",None)
        question_image=record.pop("_question_image",False)
        answer_image=record.pop("_answer_image",False)
        translation=translations.get(str(record["sortOrder"]),"")
        translation_text=translation.strip() if isinstance(translation,str) else ""
        if isinstance(translation,dict):
            translated_labels={str(part.get("label","")).strip().strip("()").lower() for part in translation.get("parts",[]) if isinstance(part,dict)}
        elif translation_text:
            translated_labels={match.group(1).lower() for match in re.finditer(rf"\(({SUBQUESTION_LABEL})\)",translation_text)}
        else:
            translated_labels=set()
        question="".join(question_line_with_inline_parts(text,markup,translated_labels) for text,markup in question_lines)
        raw_sections=split_answer_sections(answer_lines,translated_labels)
        unmatched_answer_content=False
        if translated_labels:
            completed_labels=set()
            for index,(label,lines) in enumerate(raw_sections):
                if label in translated_labels and has_final_source_answer(lines):
                    completed_labels.add(label)
                if translated_labels.issubset(completed_labels):
                    unmatched_answer_content=any(lines for _,lines in raw_sections[index+1:])
                    raw_sections=raw_sections[:index+1]
                    break
        has_answer_parts=any(label is not None for label,_ in raw_sections)
        shared_given=[]
        if raw_sections and raw_sections[0][0] is None and any(label for label,_ in raw_sections[1:]):
            shared_given=raw_sections[0][1]
            raw_sections=raw_sections[1:]
        extracted_given=[]
        remaining_sections=[]
        for label,lines in raw_sections:
            if has_answer_parts and label is None and is_source_given_section(lines):
                extracted_given.extend(lines)
            else:
                remaining_sections.append((label,lines))
        shared_given.extend(extracted_given)
        source_given_text=" ".join(text for text,_ in shared_given).lower()
        if "mass number" in source_given_text and "atomic number" in source_given_text:
            shared_given=[(text,markup) for text,markup in shared_given if text.strip().lower() not in {"mass number","atomic number"}]
        answer_sections=[]
        for label,lines in remaining_sections:
            first_find=next((i for i,(text,_) in enumerate(lines) if "?" in text),None)
            if first_find is not None:
                given=[markup for _,markup in lines[:first_find]]
                tail=lines[first_find:]
                find_count=0
                while find_count<len(tail) and "?" in tail[find_count][0]:
                    find_count+=1
                find=[markup for _,markup in tail[:find_count]]
                steps=tail[find_count:]
            else:
                given=[]; find=[]; steps=lines
            answer_sections.append({"label":label,"given":given,"find":find,"steps":steps})
        given_sections=([{"label":None,"given":[markup for _,markup in shared_given],"find":[]}]
            if shared_given else [])
        given_sections.extend(section for section in answer_sections if section["given"] or section["find"])
        solution_sections=[section for section in answer_sections if section["steps"]]
        answer_translation=translation.get("answer","") if isinstance(translation,dict) else ""
        if isinstance(answer_translation,dict):
            answer_statement=str(answer_translation.get("statement","")).strip()
            raw_answer_parts=answer_translation.get("parts",[])
            if not isinstance(raw_answer_parts,list): raw_answer_parts=[]
            answer_parts={
                str(part.get("label","")).strip().strip("()").lower():str(part.get("text","")).strip()
                for part in raw_answer_parts
                if isinstance(part,dict)
            }
        else:
            answer_statement=str(answer_translation).strip()
            answer_parts={}
        has_answer_translation=bool(answer_statement or any(answer_parts.values()))
        answer_kind_setting=str(translation.get("answerKind","")).strip().lower() if isinstance(translation,dict) else ""
        short_answer=is_short_answer(given_sections,solution_sections) or (has_answer_translation and answer_kind_setting!="mixed")
        source_warnings=[]
        if question_image: source_warnings.append("question-contains-image")
        if answer_image: source_warnings.append("answer-contains-image")
        if not answer_lines: source_warnings.append("no-text-answer")
        if unmatched_answer_content: source_warnings.append("unmatched-answer-content")
        if source_warnings: record["sourceWarnings"]=source_warnings
        title=record["title"]
        answer_kind=' data-answer-kind="short"' if short_answer else ''
        details=[f'<article class="problem-card g12-calculation-card"{answer_kind}>',f'<div class="problem-number"><span>{html.escape(title)}</span></div>',f'<div class="problem-question">{question}</div>']
        has_answer=bool(answer_sections or translation_text or translation)
        if has_answer:
            details.append('<div class="problem-content"><details><summary>အဖြေနှင့် တွက်နည်းကြည့်ရန်</summary><div class="answer-content">')
        translated_parts=[]
        if translation_text or isinstance(translation,dict):
            if isinstance(translation,dict):
                statement=str(translation.get("statement","")).strip()
                part_matches=translation.get("parts",[])
            else:
                matches=list(re.finditer(rf'\(({SUBQUESTION_LABEL})\)\s*(.*?)(?=\s*\(({SUBQUESTION_LABEL})\)\s*|$)',translation_text))
                statement=translation_text[:matches[0].start()].strip() if matches else translation_text
                part_matches=[{"label":match.group(1),"text":match.group(2).strip()} for match in matches]
            details.append('<section class="question-translation"><h4>မေးခွန်းဘာသာပြန်</h4>')
            if statement: details.append(f'<p class="answer-translation">{html.escape(statement)}</p>')
            if part_matches:
                details.append('<div class="answer-questions">')
                for match in part_matches:
                    part_label=str(match["label"]).strip().strip("()").lower()
                    part_text=str(match["text"]).strip()
                    translated_parts.append((part_label,part_text))
                    details.append(f'<div class="numbered-question"><span class="question-index">({part_label})</span><span>{html.escape(part_text)}</span></div>')
                details.append('</div>')
            details.append('</section>')
        if given_sections:
            details.append('<h4 class="solution-heading">ပေးထားချက်နှင့် ရှာရန်</h4>')
            for section in given_sections:
                details.append('<section class="given-list">')
                if section["label"]:
                    details.append(f'<h4 class="solution-heading">({html.escape(section["label"])})</h4>')
                if section["given"]:
                    details.append('<div class="given-values">'+''.join(f'<div>{line}</div>' for line in section["given"])+'</div>')
                if section["find"]:
                    details.append('<div class="find-values">'+''.join(f'<div>{line}</div>' for line in section["find"])+'</div>')
                details.append('</section>')
        if solution_sections:
            if short_answer:
                details.append('<section class="short-answer"><h4>အဖြေ</h4>')
                if answer_statement:
                    details.append(f'<p class="short-answer-translation">{html.escape(answer_statement)}</p>')
                for section in solution_sections:
                    label=section["label"]
                    if label:
                        details.append(f'<div class="short-answer-part"><span class="question-index">({html.escape(label)})</span>')
                    translated_answer=answer_parts.get(label,"")
                    if translated_answer:
                        details.append(f'<p class="short-answer-translation">{html.escape(translated_answer)}</p>')
                    for _,markup in section["steps"]:
                        details.append(f'<p class="short-answer-source">{markup}</p>')
                    if label:
                        details.append('</div>')
                details.append('</section>')
            else:
                details.append('<h4 class="solution-heading">အဆင့်လိုက် ဖြေရှင်းချက်</h4><div class="solution-steps">')
            final_answers={}
            has_labeled_solutions=any(section["label"] is not None for section in solution_sections)
            for section in ([] if short_answer else solution_sections):
                label=section["label"]
                lines=section["steps"]
                badge=label or '•'
                translated_part=next((text for part,text in translated_parts if part==label),"")
                heading=translated_part or (f'မေးခွန်း ({label}) ကို ဖြေရှင်းရန်' if label else 'တွက်ချက်မှု')
                heading=re.sub(r'[?？.\u104b]+\s*$','',heading)
                heading=re.sub(r'\s*(ကို\s*)?(ရှာ|တွက်|ဖော်ပြ)ပါ$',' ကို ရှာရန်',heading)
                details.append(f'<article class="solution-step"><span class="step-number">{html.escape(badge)}</span><h4>{heading}</h4><div class="equation-lines">')
                for line in group_solution_lines(lines): details.append(f'<div class="equation">{line}</div>')
                mixed_answer=answer_parts.get(label,"") if label else answer_statement
                if answer_kind_setting=="mixed" and mixed_answer:
                    details.append(f'<p class="answer-translation">{html.escape(mixed_answer)}</p>')
                last_answer=next(((text,line) for text,line in reversed(lines) if '<strong>' in line or 'mathvariant="bold"' in line),None)
                if last_answer:
                    answer_text,answer_markup=last_answer
                elif lines:
                    answer_text,answer_markup=lines[-1]
                else:
                    answer_text=answer_markup=""
                if answer_markup:
                    markup_text=html.unescape(re.sub(r"<[^>]*>","",answer_markup))
                    last_equals=markup_text.rfind('=')
                    answer_value=(paragraph_html_from_visible_offset(answer_markup,last_equals+1) if last_equals>=0 else answer_markup).strip()
                    if "mass number" in source_given_text and "atomic number" in source_given_text:
                        if len(lines)>=2 and all(re.fullmatch(r"\s*[+-]?\d+(?:\.\d+)?\s*",text) for text,_ in lines[-2:]):
                            answer_value=f"mass number: {lines[-2][0].strip()}; atomic number: {lines[-1][0].strip()}"
                    answer_value=re.sub(r'</?strong>','',answer_value)
                    while True:
                        cleaned=re.sub(r'<([A-Za-z][A-Za-z0-9]*)\b[^>]*>\s*</\1>','',answer_value)
                        if cleaned==answer_value: break
                        answer_value=cleaned
                    answer_value=answer_value.strip()
                    if answer_value and not re.fullmatch(r"[.…\s]*",answer_text) and not (label is None and has_labeled_solutions) and not (answer_kind_setting=="mixed" and label in answer_parts):
                        final_answers[label]=(label,heading,answer_value)
                details.append('</div></article>')
            if not short_answer: details.append('</div>')
            if final_answers:
                details.append('<section class="result-card"><h4>အဖြေ</h4>')
                part_order={label:index for index,(label,_) in enumerate(translated_parts)}
                source_order={label:index for index,label in enumerate(final_answers)}
                ordered_answers=sorted(final_answers.values(),key=lambda answer:(part_order.get(answer[0],len(part_order)),source_order[answer[0]]))
                for label,heading,line in ordered_answers:
                    answer_label=f'({label}) {heading}' if label else heading
                    details.append(f'<div class="result-row"><span>{html.escape(answer_label)}</span><strong>{line}</strong></div>')
                details.append('</section>')
        if has_answer: details.append('</div></details></div>')
        details.append('</article>')
        record["content"]={"html":"".join(details)}
    return records


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--docx",action="append",required=True,help="DOCX source; pass in source order")
    parser.add_argument("--output",required=True)
    parser.add_argument("--translations",help="JSON object keyed by source order, with Burmese question translations")
    parser.add_argument("--grade",type=int,choices=(10,11,12),default=12)
    parser.add_argument("--chapters",help="Comma-separated chapter numbers expected in the output")
    parser.add_argument("--expected",type=int,help="Expected number of extracted cards")
    parser.add_argument("--require-translations",action="store_true",help="Require a non-empty translation for every extracted record")
    args=parser.parse_args()
    files=[Path(name) for name in args.docx]
    for file in files:
        if not file.is_file(): parser.error(f"Source file not found: {file}")
    translations=json.loads(Path(args.translations).read_text()) if args.translations else {}
    records=build_cards(files,translations,args.grade)
    if args.require_translations:
        def has_translation(value):
            if isinstance(value,str): return bool(value.strip())
            if not isinstance(value,dict): return False
            statement=value.get("statement","")
            parts=value.get("parts",[])
            if not isinstance(statement,str) or not isinstance(parts,list): return False
            if any(not isinstance(part,dict) or not str(part.get("label","")).strip() or not str(part.get("text","")).strip() for part in parts): return False
            return bool(statement.strip() or parts)
        missing=[record["sortOrder"] for record in records if not has_translation(translations.get(str(record["sortOrder"])))]
        if missing:
            print(f"Missing or incomplete translations for source records: {missing}",file=sys.stderr)
            raise SystemExit(2)
        def has_answer_translation(record):
            markup=record["content"]["html"]
            if 'data-answer-kind="short"' not in markup: return True
            parts=re.findall(r'<div class="short-answer-part">(.*?)</div>',markup,re.S)
            start=markup.find('<section class="short-answer">')
            first_part=markup.find('<div class="short-answer-part">',start)
            shared_translation='class="short-answer-translation"' in markup[start:first_part if first_part>=0 else None]
            return shared_translation or (
                bool(parts) and all('class="short-answer-translation"' in part for part in parts)
            ) or (not parts and 'class="short-answer-translation"' in markup[start:])
        missing_answers=[
            record["sortOrder"] for record in records
            if 'data-answer-kind="short"' in record["content"]["html"]
            and not has_answer_translation(record)
        ]
        if missing_answers:
            print(f"Missing Burmese short-answer translations for source records: {missing_answers}",file=sys.stderr)
            raise SystemExit(2)
    expected_count=args.expected if args.expected is not None else (225 if args.grade==12 else None)
    if expected_count is not None and len(records)!=expected_count:
        print(f"Expected {expected_count} calculation cards, extracted {len(records)}.",file=sys.stderr)
        raise SystemExit(2)
    by_chapter={}
    for record in records: by_chapter[record["chapter"]]=by_chapter.get(record["chapter"],0)+1
    expected_chapters=args.chapters.split(",") if args.chapters else ([str(i) for i in range(1,14)] if args.grade==12 else None)
    if expected_chapters and sorted(by_chapter,key=int)!=expected_chapters:
        raise SystemExit(f"Unexpected chapter set: {sorted(by_chapter)}")
    Path(args.output).write_text(json.dumps(records,ensure_ascii=False,indent=2)+"\n")
    print(f"Wrote {len(records)} records: {by_chapter}")


if __name__=="__main__": main()
