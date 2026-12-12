from io import BytesIO
from pathlib import Path
from fastapi import Response, HTTPException
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont


def report(kind,sales):
    headers=["Sipariş","Tarih","Ürün","Kazanan","Satış (TL)","Komisyon","Net (TL)"]
    rows=[[s["order_id"],s["created_at"].strftime("%d.%m.%Y"),s["title"],s["winner"],
           s["amount"],s["commission"],s["amount"]-s["commission"]] for s in sales]
    rows.append(["","","Toplam","",*[sum(r[i] for r in rows) for i in range(4,7)]])
    out=BytesIO()
    if kind=="xlsx":
        book=Workbook()
        sheet=book.active
        sheet.title="Satışlar"
        sheet.freeze_panes="A2"
        sheet.append(headers)
        for row in rows:
            sheet.append(row)
            for col in ("C","D"):
                sheet[f"{col}{sheet.max_row}"].data_type="s"
            for col in "EFG":
                sheet[f"{col}{sheet.max_row}"].number_format='#,##0.00'
        for c,w in zip(sheet[1],[14,16,48,18,20,20,20]):
            sheet.column_dimensions[c.column_letter].width=w
            c.font=Font(color="FFFFFF",bold=True)
            c.fill=PatternFill("solid",fgColor="493599")
        book.save(out)
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    elif kind=="pdf":
        font=next(p for p in [Path("C:/Windows/Fonts/arial.ttf"),Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")] if p.exists())
        pdfmetrics.registerFont(TTFont("Bidora",str(font)))
        pdf=Canvas(out,pagesize=(842,595))
        for start in range(0,len(rows),20):
            pdf.setFillColorRGB(.20,.14,.48)
            pdf.setFont("Bidora",19)
            pdf.drawString(32,551,"Bidora  /  Satış raporu")
            pdf.setFont("Bidora",10)
            pdf.drawRightString(807,551,f"Sayfa {start//20+1}")
            for i,row in enumerate([headers]+rows[start:start+20]):
                y=508-i*23
                pdf.setFillColorRGB(*((.24,.16,.53) if i==0 else (.96,.96,.99) if i%2 else (1,1,1)))
                pdf.rect(30,y-6,782,22,fill=1,stroke=0)
                pdf.setFillColorRGB(*((1,1,1) if not i else (.11,.12,.23)))
                for j,(x,value) in enumerate(zip([36,93,170,416,596,696,806],row)):
                    if j>=4:
                        pdf.drawRightString(x,y,f"{value:,.2f}" if i else value)
                    else:
                        text=str(value)
                        if pdf.stringWidth(text,"Bidora",10)>[55,74,232,80][j]:
                            while pdf.stringWidth(text,"Bidora",10)>[49,68,226,74][j]:
                                text=text[:-1]
                            text+="…"
                        pdf.drawString(x,y,text)
            pdf.showPage()
        pdf.save()
        mime="application/pdf"
    else:
        raise HTTPException(404)
    return Response(out.getvalue(),media_type=mime,headers={"Content-Disposition":f'attachment; filename="bidora-satis.{kind}"'})
