from __future__ import annotations

from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output" / "pdf" / "云序计划-评委使用说明.pdf"
PAGE_WIDTH, PAGE_HEIGHT = A4
LEFT = RIGHT = 19 * mm
TOP = 18 * mm
BOTTOM = 16 * mm
WIDTH = PAGE_WIDTH - LEFT - RIGHT

DARK = colors.HexColor("#15342B")
DARK_2 = colors.HexColor("#1F473A")
GREEN = colors.HexColor("#2FB58A")
GREEN_SOFT = colors.HexColor("#E8F5EF")
INK = colors.HexColor("#1D312A")
MUTED = colors.HexColor("#62756C")
LINE = colors.HexColor("#D8E5DE")
WARM = colors.HexColor("#F4EAD9")
WARN = colors.HexColor("#A65235")

FONT_REGULAR = Path(r"C:\Windows\Fonts\msyh.ttc")
FONT_BOLD = Path(r"C:\Windows\Fonts\msyhbd.ttc")
pdfmetrics.registerFont(TTFont("YH", str(FONT_REGULAR), subfontIndex=0))
pdfmetrics.registerFont(TTFont("YHB", str(FONT_BOLD), subfontIndex=0))
pdfmetrics.registerFontFamily("YH", normal="YH", bold="YHB", italic="YH", boldItalic="YHB")

base = getSampleStyleSheet()["BodyText"]
BODY = ParagraphStyle(
    "Body",
    parent=base,
    fontName="YH",
    fontSize=9.5,
    leading=16,
    textColor=INK,
    wordWrap="CJK",
    spaceAfter=5,
)
SMALL = ParagraphStyle("Small", parent=BODY, fontSize=8.2, leading=13, textColor=MUTED)
TINY = ParagraphStyle("Tiny", parent=BODY, fontSize=7.2, leading=11, textColor=MUTED)
TITLE = ParagraphStyle(
    "Title",
    parent=BODY,
    fontName="YHB",
    fontSize=29,
    leading=38,
    textColor=INK,
)
SUBTITLE = ParagraphStyle(
    "Subtitle",
    parent=BODY,
    fontSize=11,
    leading=19,
    textColor=MUTED,
)
H1 = ParagraphStyle(
    "H1",
    parent=BODY,
    fontName="YHB",
    fontSize=18,
    leading=25,
    textColor=DARK,
    spaceBefore=4,
    spaceAfter=8,
)
H2 = ParagraphStyle(
    "H2",
    parent=BODY,
    fontName="YHB",
    fontSize=11,
    leading=16,
    textColor=GREEN,
    spaceBefore=8,
    spaceAfter=4,
)
TABLE_HEAD = ParagraphStyle(
    "TableHead",
    parent=BODY,
    fontName="YHB",
    fontSize=8.1,
    leading=11,
    textColor=colors.white,
)
TABLE_BODY = ParagraphStyle(
    "TableBody",
    parent=BODY,
    fontSize=8,
    leading=12,
    spaceAfter=0,
)


def p(text: str, style=BODY) -> Paragraph:
    return Paragraph(str(text).replace("\n", "<br/>"), style)


def table(rows: list[list[str]], widths: list[float], header=True) -> Table:
    body = []
    for row_index, row in enumerate(rows):
        style = TABLE_HEAD if header and row_index == 0 else TABLE_BODY
        body.append([p(cell, style) for cell in row])
    result = Table(body, colWidths=widths, repeatRows=1 if header else 0)
    result.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), DARK if header else colors.white),
                ("GRID", (0, 0), (-1, -1), 0.55, LINE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, GREEN_SOFT]),
            ]
        )
    )
    return result


def callout(title: str, text: str, warm=False) -> Table:
    bg = WARM if warm else GREEN_SOFT
    bar = WARN if warm else GREEN
    result = Table(
        [[p(title, ParagraphStyle("co-title", parent=BODY, fontName="YHB")), p(text, SMALL)]],
        colWidths=[34 * mm, WIDTH - 34 * mm],
    )
    result.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("LINEBEFORE", (0, 0), (0, -1), 4, bar),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 9),
                ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 9),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
            ]
        )
    )
    return result


def page(canvas, doc) -> None:
    if doc.page == 1:
        canvas.saveState()
        canvas.setFillColor(DARK)
        canvas.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, fill=1, stroke=0)
        canvas.setFillColor(DARK_2)
        canvas.circle(PAGE_WIDTH - 26 * mm, PAGE_HEIGHT - 31 * mm, 52 * mm, fill=1, stroke=0)
        canvas.setFillColor(GREEN)
        canvas.circle(PAGE_WIDTH - 26 * mm, PAGE_HEIGHT - 31 * mm, 23 * mm, fill=1, stroke=0)
        canvas.restoreState()
        return

    canvas.saveState()
    canvas.setStrokeColor(LINE)
    canvas.line(LEFT, PAGE_HEIGHT - 12 * mm, PAGE_WIDTH - RIGHT, PAGE_HEIGHT - 12 * mm)
    canvas.setFont("YHB", 7.4)
    canvas.setFillColor(DARK)
    canvas.drawString(LEFT, PAGE_HEIGHT - 9 * mm, "云序计划  |  评委使用说明")
    canvas.setFont("YH", 7)
    canvas.setFillColor(MUTED)
    canvas.drawRightString(PAGE_WIDTH - RIGHT, PAGE_HEIGHT - 9 * mm, "2026-10-24")
    canvas.line(LEFT, 11.5 * mm, PAGE_WIDTH - RIGHT, 11.5 * mm)
    canvas.drawString(LEFT, 7.5 * mm, "AI 成长规划平台")
    canvas.drawRightString(PAGE_WIDTH - RIGHT, 7.5 * mm, f"{doc.page:02d}")
    canvas.restoreState()


def story():
    items = [
        Spacer(1, 38 * mm),
        p("YUNXU PLAN  /  JUDGE GUIDE", ParagraphStyle("kicker", parent=BODY, fontName="YHB", fontSize=9, textColor=colors.HexColor("#9FE2C9"))),
        Spacer(1, 7),
        p("云序计划", ParagraphStyle("cover", parent=TITLE, fontSize=40, leading=50, textColor=colors.HexColor("#F5FAF7"))),
        p("评委使用说明", ParagraphStyle("cover-sub", parent=TITLE, fontSize=21, leading=31, textColor=colors.HexColor("#C9E2D7"))),
        Spacer(1, 16 * mm),
        p("8 分钟内体验“目标 - 计划 - 执行 - 复盘 - AI 调整”的完整成长闭环", ParagraphStyle("cover-desc", parent=SUBTITLE, fontSize=12, leading=21, textColor=colors.HexColor("#B5D1C5"))),
        Spacer(1, 55 * mm),
        p("版本 1.0  |  2026-10-24", ParagraphStyle("cover-meta", parent=SUBTITLE, fontSize=9.5, textColor=colors.HexColor("#AFCBC0"))),
        PageBreak(),
    ]

    items += [
        p("使用前说明", H1),
        p("本说明用于协助评委快速体验云序计划，不替代技术文档。评审账号、在线演示地址和本地启动方式以比赛提交页面或现场工作人员提供的信息为准。"),
        Spacer(1, 4),
        table(
            [
                ["项目", "说明"],
                ["产品定位", "AI 成长规划平台，重点展示执行数据如何参与计划调整"],
                ["体验时长", "完整路径约 8 分钟，核心 AI 路径约 3 分钟"],
                ["建议设备", "电脑浏览器；如有手机，可额外体验移动端和深色主题"],
                ["演示环境", "HTTPS 在线演示或现场本地演示，以提交信息为准"],
                ["隐私说明", "请勿在公开视频或截图中记录账号密码、Token 和 API Key"],
            ],
            [31 * mm, WIDTH - 31 * mm],
        ),
        Spacer(1, 8),
        callout("给评委的重点", "请重点观察四件事：计划是否来自真实执行数据、AI 建议是否可操作、不同账号的数据是否隔离、网络中断时是否不会伪造同步成功。"),
        p("推荐体验路线", H2),
        table(
            [
                ["顺序", "操作", "观察重点", "预计"],
                ["1", "登录普通用户", "首页先给出今天最该做什么", "20 秒"],
                ["2", "打开任务和长期目标", "任务可编辑并与目标关联", "60 秒"],
                ["3", "在首页快速记录", "习惯、灵感、复盘不必跳页", "60 秒"],
                ["4", "进入成长复盘并执行 AI 解读", "AI 只基于统计数据处理", "90 秒"],
                ["5", "在 AI 计划助手中调整计划", "建议可复制并同步云序助手", "70 秒"],
                ["6", "向云序助手提问", "范围限制与任务确认写入", "50 秒"],
                ["7", "管理员发放积分并查看日志", "服务端权限与审计记录", "60 秒"],
                ["8", "切换深色主题或手机体验", "主题表面、触控与移动布局", "60 秒"],
            ],
            [12 * mm, 52 * mm, WIDTH - 90 * mm, 22 * mm],
        ),
        PageBreak(),
    ]

    items += [
        p("分步骤体验", H1),
        p("1. 登录与首页", H2),
        p("使用评审专用普通账号登录。首页顶部显示今日结论，下方依次为今日任务、今日快速记录和常用工具。任务完成率和时间冲突来自真实数据，不使用静态展示图。"),
        p("2. 任务、目标与快捷记录", H2),
        p("点击任务可查看详情并修改名称、日期、时间段和分类。长期目标支持关联任务和里程碑，进度自动计算。习惯、灵感和今日复盘可以直接在首页填写。"),
        p("3. 成长复盘与 AI 数据解读", H2),
        p("选择昨天、近 7 天或近 30 天查看统计。AI 解读只接收完成率、时间分配和冲突汇总，输出总结、发现和一条可执行建议；需要由用户确认后才写入今日复盘。"),
        p("4. AI 计划调整与云序助手", H2),
        p("AI 计划助手会读取长期目标、未来七天安排和最近七天执行情况。生成后可复制建议、点击“知道了”，或打开云序助手查看同步的调整记录。"),
        p("5. 管理员闭环", H2),
        p("使用管理员账号可以发放积分、查看积分流水、查看操作日志并配置 AI 状态。普通用户不能调用管理员接口，权限由服务端重新校验。"),
        p("6. 同步、移动端与离线", H2),
        p("同一账号在第二设备登录后可读取相同工作区。两个设备同时修改会出现版本冲突，不静默覆盖。HTTPS 环境断网后可继续查看本机工作区，恢复网络后自动同步。"),
        PageBreak(),
    ]

    items += [
        p("评审关注点", H1),
        table(
            [
                ["评审维度", "可观察证据"],
                ["产品价值", "计划不是一次性清单，执行数据会进入复盘和下一次调整"],
                ["AI 深度", "结构化数据输入、JSON 输出限制、范围控制、用户确认写入"],
                ["技术实现", "Worker 鉴权、D1 快照同步、409 冲突保护、Service Worker 离线壳"],
                ["安全性", "PBKDF2、7 天会话、管理员服务端校验、Key 不向前端回传"],
                ["工程质量", "23 个后端用例、浏览器 E2E、启动器故障注入和环境自检"],
                ["完整性", "README、技术文档、视频脚本、评委说明和验收清单齐备"],
            ],
            [36 * mm, WIDTH - 36 * mm],
        ),
        Spacer(1, 8),
        p("常见问题", H2),
        table(
            [
                ["现象", "处理方式"],
                ["AI 暂时不可用", "说明服务未配置或网络暂不可用，基础任务和统计仍可使用"],
                ["提示云端数据冲突", "选择云端查看或撤销，不直接覆盖另一份数据"],
                ["HTTPS 地址无法打开", "联系现场工作人员确认电脑和隧道仍在运行"],
                ["页面显示离线", "说明本机数据仍保留，恢复网络后会同步"],
                ["积分不足", "由管理员在管理端发放，积分不影响基础任务管理"],
            ],
            [48 * mm, WIDTH - 48 * mm],
        ),
        Spacer(1, 8),
        callout("一句话理解云序", "云序不是套壳聊天机器人，而是让真实执行数据参与计划分析和调整的个人成长工作台。", warm=True),
        Spacer(1, 8),
        p("需要更深入了解架构、AI 方案、数据模型、可靠性和测试结果时，请继续阅读《云序计划-技术文档》。", SMALL),
        Spacer(1, 14),
        p("感谢各位评委老师体验云序计划。", ParagraphStyle("thanks", parent=BODY, fontName="YHB", fontSize=12, leading=20, textColor=GREEN)),
    ]
    return items


def main() -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(OUTPUT),
        pagesize=A4,
        leftMargin=LEFT,
        rightMargin=RIGHT,
        topMargin=TOP,
        bottomMargin=BOTTOM,
        title="云序计划 - 评委使用说明",
        author="云序计划项目组",
        subject="项目评审操作指南",
        creator="Codex",
    )
    doc.build(story(), onFirstPage=page, onLaterPages=page)
    print(OUTPUT)


if __name__ == "__main__":
    main()
