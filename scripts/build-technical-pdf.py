from __future__ import annotations

import re
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Flowable,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output" / "pdf" / "云序计划-技术文档.pdf"

PAGE_WIDTH, PAGE_HEIGHT = A4
LEFT = 18 * mm
RIGHT = 18 * mm
TOP = 18 * mm
BOTTOM = 16 * mm
CONTENT_WIDTH = PAGE_WIDTH - LEFT - RIGHT

DARK = colors.HexColor("#15342B")
DARK_2 = colors.HexColor("#1E4438")
PRIMARY = colors.HexColor("#2FB58A")
PRIMARY_SOFT = colors.HexColor("#E8F5EF")
INK = colors.HexColor("#1D312A")
MUTED = colors.HexColor("#62756C")
LINE = colors.HexColor("#D8E5DE")
PAPER = colors.HexColor("#FBFCF8")
WARM = colors.HexColor("#F3EAD9")
WARN = colors.HexColor("#A0482E")

FONT_REGULAR = Path(r"C:\Windows\Fonts\msyh.ttc")
FONT_BOLD = Path(r"C:\Windows\Fonts\msyhbd.ttc")


def register_fonts() -> None:
    if not FONT_REGULAR.exists() or not FONT_BOLD.exists():
        raise FileNotFoundError("Microsoft YaHei fonts were not found.")
    pdfmetrics.registerFont(TTFont("YH", str(FONT_REGULAR), subfontIndex=0))
    pdfmetrics.registerFont(TTFont("YHB", str(FONT_BOLD), subfontIndex=0))
    pdfmetrics.registerFontFamily(
        "YH",
        normal="YH",
        bold="YHB",
        italic="YH",
        boldItalic="YHB",
    )


register_fonts()
styles = getSampleStyleSheet()

BODY = ParagraphStyle(
    "BodyCN",
    parent=styles["BodyText"],
    fontName="YH",
    fontSize=9.4,
    leading=16,
    textColor=INK,
    wordWrap="CJK",
    spaceAfter=5,
)
SMALL = ParagraphStyle(
    "SmallCN",
    parent=BODY,
    fontSize=8.1,
    leading=12.8,
    textColor=MUTED,
)
TINY = ParagraphStyle(
    "TinyCN",
    parent=BODY,
    fontSize=7.1,
    leading=10.5,
    textColor=MUTED,
)
H1 = ParagraphStyle(
    "H1CN",
    parent=BODY,
    fontName="YHB",
    fontSize=24,
    leading=31,
    textColor=INK,
    spaceBefore=0,
    spaceAfter=8,
)
H2 = ParagraphStyle(
    "H2CN",
    parent=BODY,
    fontName="YHB",
    fontSize=14,
    leading=20,
    textColor=DARK,
    spaceBefore=10,
    spaceAfter=5,
)
H3 = ParagraphStyle(
    "H3CN",
    parent=BODY,
    fontName="YHB",
    fontSize=10.5,
    leading=16,
    textColor=PRIMARY,
    spaceBefore=5,
    spaceAfter=3,
)
COVER_KICKER = ParagraphStyle(
    "CoverKicker",
    parent=BODY,
    fontName="YHB",
    fontSize=8.5,
    leading=12,
    textColor=colors.HexColor("#9FE2C9"),
    spaceAfter=11,
)
COVER_TITLE = ParagraphStyle(
    "CoverTitle",
    parent=BODY,
    fontName="YHB",
    fontSize=38,
    leading=48,
    textColor=colors.HexColor("#F4FAF7"),
    spaceAfter=8,
)
COVER_SUB = ParagraphStyle(
    "CoverSub",
    parent=BODY,
    fontSize=15,
    leading=24,
    textColor=colors.HexColor("#C8DED4"),
)
CHAPTER_NUM = ParagraphStyle(
    "ChapterNum",
    parent=BODY,
    fontName="YHB",
    fontSize=8.5,
    leading=11,
    textColor=colors.white,
    alignment=TA_CENTER,
)
TABLE_HEAD = ParagraphStyle(
    "TableHead",
    parent=BODY,
    fontName="YHB",
    fontSize=8.1,
    leading=11.5,
    textColor=colors.white,
)
TABLE_BODY = ParagraphStyle(
    "TableBody",
    parent=BODY,
    fontSize=8.0,
    leading=12.2,
    spaceAfter=0,
)
QUOTE = ParagraphStyle(
    "Quote",
    parent=BODY,
    fontName="YHB",
    fontSize=10.2,
    leading=17,
    textColor=DARK,
)


class AccentRule(Flowable):
    def __init__(self, width: float = 42, height: float = 4):
        super().__init__()
        self.width = width
        self.height = height

    def draw(self) -> None:
        self.canv.setFillColor(PRIMARY)
        self.canv.roundRect(0, 0, self.width, self.height, 2, fill=1, stroke=0)


def format_markup(text: str) -> str:
    return re.sub(r"`([^`]+)`", r'<font name="Courier">\1</font>', str(text))


def p(text: str, style=BODY) -> Paragraph:
    return Paragraph(format_markup(text), style)


def bullets(items: list[str]) -> list[Paragraph]:
    result = []
    for item in items:
        result.append(
            Paragraph(
                format_markup(item),
                ParagraphStyle(
                    f"bullet-{len(result)}",
                    parent=BODY,
                    leftIndent=12,
                    firstLineIndent=-12,
                    bulletIndent=0,
                ),
                bulletText="•",
            )
        )
    return result


def chapter(number: str, title: str, lead: str) -> list[Flowable]:
    chip = Table(
        [[Paragraph(f"第 {number} 章", CHAPTER_NUM)]],
        colWidths=[48],
        rowHeights=[18],
    )
    chip.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PRIMARY),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                ("ROUNDEDCORNERS", [8, 8, 8, 8]),
            ]
        )
    )
    return [
        chip,
        Spacer(1, 8),
        p(title, H1),
        AccentRule(),
        Spacer(1, 7),
        p(lead, ParagraphStyle("lead", parent=BODY, fontSize=10.2, leading=17, textColor=MUTED)),
        Spacer(1, 8),
    ]


def callout(title: str, body: str, tone: str = "primary") -> Table:
    bg = PRIMARY_SOFT if tone == "primary" else WARM
    bar = PRIMARY if tone == "primary" else WARN
    table = Table(
        [
            [
                p(title, ParagraphStyle("callout-title", parent=QUOTE, fontSize=9.2)),
                p(body, SMALL),
            ]
        ],
        colWidths=[104, CONTENT_WIDTH - 104],
    )
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("LINEBEFORE", (0, 0), (0, -1), 4, bar),
                ("BOX", (0, 0), (-1, -1), 0.6, colors.Color(0, 0, 0, 0)),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 9),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
                ("ROUNDEDCORNERS", [8, 8, 8, 8]),
            ]
        )
    )
    return table


def data_table(rows: list[list[str]], widths: list[float], header=True) -> Table:
    data = []
    for row_index, row in enumerate(rows):
        style = TABLE_HEAD if header and row_index == 0 else TABLE_BODY
        data.append([p(str(cell), style) for cell in row])
    table = Table(data, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), DARK if header else PAPER),
                ("TEXTCOLOR", (0, 0), (-1, -1), INK),
                ("GRID", (0, 0), (-1, -1), 0.55, LINE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PRIMARY_SOFT]),
            ]
        )
    )
    return table


def flow(items: list[str], accent_last=False) -> Table:
    cells = []
    widths = []
    for index, item in enumerate(items):
        if index:
            cells.append(p("→", ParagraphStyle("arrow", parent=BODY, alignment=TA_CENTER, textColor=PRIMARY, fontSize=14)))
            widths.append(16)
        cells.append(
            p(
                item,
                ParagraphStyle(
                    "flow-item",
                    parent=BODY,
                    fontName="YHB",
                    fontSize=8.2,
                    leading=12,
                    textColor=colors.white if accent_last and index == len(items) - 1 else DARK,
                    alignment=TA_CENTER,
                ),
            )
        )
        widths.append((CONTENT_WIDTH - 16 * (len(items) - 1)) / len(items))
    table = Table([cells], colWidths=widths, rowHeights=[42])
    styles_list = [
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    index = 0
    for item_index in range(len(items)):
        if item_index:
            index += 1
        styles_list.append(("BACKGROUND", (index, 0), (index, 0), PRIMARY_SOFT if not accent_last or item_index < len(items) - 1 else DARK_2))
        styles_list.append(("BOX", (index, 0), (index, 0), 0.7, LINE if item_index < len(items) - 1 else DARK_2))
        styles_list.append(("ROUNDEDCORNERS", [8, 8, 8, 8]))
        index += 1
    table.setStyle(TableStyle(styles_list))
    return table


def architecture_diagram() -> Table:
    nodes = [
        ["浏览器端", "原生 JavaScript / CSS\n工作台、图表、离线缓存"],
        ["Cloudflare Worker", "路由、鉴权、业务校验\nAI 代理、静态资源"],
        ["Cloudflare D1", "账户、会话、积分流水\n工作区快照、配置与日志"],
    ]
    row = []
    for title, body in nodes:
        row.append(
            Table(
                [
                    [p(title, ParagraphStyle("node-title", parent=QUOTE, fontSize=9.5))],
                    [p(body.replace("\n", "<br/>"), ParagraphStyle("node-body", parent=SMALL, textColor=MUTED))],
                ],
                colWidths=[(CONTENT_WIDTH - 40) / 3],
            )
        )
        for node in row:
            node.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                        ("BOX", (0, 0), (-1, -1), 0.8, LINE),
                        ("LEFTPADDING", (0, 0), (-1, -1), 9),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                        ("TOPPADDING", (0, 0), (-1, -1), 8),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                        ("ROUNDEDCORNERS", [8, 8, 8, 8]),
                    ]
                )
            )
    diagram = Table(
        [[row[0], p("→", ParagraphStyle("arch-arrow", parent=BODY, alignment=TA_CENTER, textColor=PRIMARY, fontSize=15)), row[1], p("+", ParagraphStyle("arch-plus", parent=BODY, alignment=TA_CENTER, textColor=PRIMARY, fontSize=14)), row[2]]],
        colWidths=[(CONTENT_WIDTH - 40) / 3, 20, (CONTENT_WIDTH - 40) / 3, 20, (CONTENT_WIDTH - 40) / 3],
    )
    diagram.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )
    return diagram


def page_decor(canvas, doc) -> None:
    if doc.page == 1:
        canvas.saveState()
        canvas.setFillColor(DARK)
        canvas.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, fill=1, stroke=0)
        canvas.setFillColor(DARK_2)
        canvas.circle(PAGE_WIDTH - 15 * mm, PAGE_HEIGHT - 22 * mm, 55 * mm, fill=1, stroke=0)
        canvas.setFillColor(PRIMARY)
        canvas.circle(PAGE_WIDTH - 15 * mm, PAGE_HEIGHT - 22 * mm, 28 * mm, fill=1, stroke=0)
        canvas.setFillColor(colors.HexColor("#8DD8BD"))
        canvas.roundRect(18 * mm, 25 * mm, 54 * mm, 4, 2, fill=1, stroke=0)
        canvas.restoreState()
        return

    canvas.saveState()
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.5)
    canvas.line(LEFT, PAGE_HEIGHT - 12 * mm, PAGE_WIDTH - RIGHT, PAGE_HEIGHT - 12 * mm)
    canvas.setFont("YHB", 7.5)
    canvas.setFillColor(DARK)
    canvas.drawString(LEFT, PAGE_HEIGHT - 9.2 * mm, "云序计划  |  AI 成长规划平台")
    canvas.setFont("YH", 7)
    canvas.setFillColor(MUTED)
    canvas.drawRightString(PAGE_WIDTH - RIGHT, PAGE_HEIGHT - 9.2 * mm, "技术方案  v1.0")
    canvas.line(LEFT, 11.5 * mm, PAGE_WIDTH - RIGHT, 11.5 * mm)
    canvas.setFont("YH", 7.2)
    canvas.drawString(LEFT, 7.6 * mm, "2026-10-26")
    canvas.drawRightString(PAGE_WIDTH - RIGHT, 7.6 * mm, f"{doc.page:02d}")
    canvas.restoreState()


def build_story() -> list[Flowable]:
    story: list[Flowable] = []

    story += [
        Spacer(1, 38 * mm),
        p("YUNXU PLAN  /  TECHNICAL REPORT", COVER_KICKER),
        p("云序计划", COVER_TITLE),
        p("AI 驱动的个人成长与计划管理平台", COVER_SUB),
        Spacer(1, 16 * mm),
        p("从目标制定、任务执行到复盘与 AI 调整，让计划随着真实执行持续进化。", ParagraphStyle("cover-desc", parent=COVER_SUB, fontSize=11, leading=19, textColor=colors.HexColor("#BBD4C8"))),
        Spacer(1, 42 * mm),
        p("技术文档", ParagraphStyle("cover-meta", parent=COVER_KICKER, fontSize=10, textColor=colors.HexColor("#DDF3E9"))),
        p("版本 1.0  |  2026-10-26", ParagraphStyle("cover-version", parent=COVER_SUB, fontSize=10, textColor=colors.HexColor("#AFCBBF"))),
        PageBreak(),
    ]

    story += chapter("00", "文档说明", "本报告说明云序计划的产品定位、技术架构、AI 方案、数据安全、可靠性设计与验证结果，供项目评审、技术复核和后续维护使用。")
    story.append(
        data_table(
            [
                ["项目信息", "内容"],
                ["项目名称", "云序计划（yunxu-plan）"],
                ["核心定位", "AI 成长规划平台，不是普通 Todo 工具"],
                ["代码基线", "Git 主分支（提交历史见仓库）"],
                ["技术路线", "原生 Web SPA + Cloudflare Workers + D1 + DeepSeek"],
                ["文档日期", "2026-10-26"],
            ],
            [42 * mm, CONTENT_WIDTH - 42 * mm],
        )
    )
    story += [Spacer(1, 7), p("文档结构", H2)]
    contents = [
        ["01 项目概述", "02 需求与用户", "03 系统架构"],
        ["04 技术选型", "05 账户与权限", "06 数据模型"],
        ["07 跨设备同步", "08 AI 技术方案", "09 AI 边界与限制"],
        ["10 AI 密钥安全", "11 工作台体验", "12 可靠性设计"],
        ["13 测试验证", "14 部署方案", "15 创新点"],
        ["16 局限与规划", "附录 A 接口", "附录 B 运行与验收"],
    ]
    story.append(data_table(contents, [CONTENT_WIDTH / 3] * 3, header=False))
    story.append(Spacer(1, 8))
    story.append(callout("文档边界", "云序使用 AI 辅助整理数据、调整计划和回答问题，但不替代用户做最终决定。所有计划草案都需要用户确认后才会写入日程。"))
    story.append(PageBreak())

    story += chapter("01", "项目概述", "很多计划工具能够记录任务，却无法根据执行偏差持续修正计划。云序以成长数据闭环为核心，把计划变成可以反馈和调整的对象。")
    story += [
        p("问题背景", H2),
        p("传统 Todo 工具侧重清单管理，长期目标和每日任务彼此割裂。用户完成率下降时，系统通常只展示红色的未完成项，不能解释偏差来源，也不会给出下一步调整。"),
        p("产品回答", H2),
        flow(["用户目标", "AI 生成计划", "执行记录", "复盘分析", "AI 调整"], accent_last=True),
        Spacer(1, 9),
        p("系统围绕一条闭环组织功能：目标进入 AI 计划助手，任务执行产生数据，成长复盘把数据变成结论，AI 再根据目标和完成情况提出调整建议。"),
        p("核心价值", H2),
    ]
    story += bullets(
        [
            "把目标、日程、习惯、复盘和学习数据放在同一个工作台里，减少跨工具切换。",
            "AI 只处理结构化的成长数据，减少空泛聊天和不可验证的回答。",
            "使用服务端版本号与全量快照同步，保证换设备后仍然看到同一份工作区。",
            "即使网络中断或服务重启，本机数据仍可继续保存，恢复连接后再同步。",
        ]
    )
    story.append(PageBreak())

    story += chapter("02", "需求与用户", "目标用户需要的不只是提醒，而是一个能持续回答“现在最该做什么”和“计划为什么失效”的个人工作台。")
    story.append(
        data_table(
            [
                ["用户", "典型场景", "主要痛点", "云序响应"],
                ["学生", "备考、阅读、英语积累", "计划理想化，执行后不会调整", "按目标拆分任务，复盘后给出减负或重排建议"],
                ["自律型用户", "习惯、健康、穿搭", "多个工具数据分散", "统一工作区快照，跨设备读取"],
                ["比赛评审", "查看完整成长闭环", "只看到页面，看不到数据流向", "可演示注册、执行、积分、复盘、AI 调整和管理端"],
                ["管理员", "发放积分、维护服务", "缺少操作记录和配置入口", "服务端权限校验、AI 配置、审计日志"],
            ],
            [26 * mm, 42 * mm, 53 * mm, CONTENT_WIDTH - 121 * mm],
        )
    )
    story += [Spacer(1, 8), p("非目标范围", H2)]
    story += bullets(
        [
            "当前不做积分商城、心愿兑换、用户间转账，避免把成长闭环稀释为虚拟经济系统。",
            "不把产品包装成通用聊天机器人，AI 必须围绕计划、执行和复盘工作。",
            "不承诺公网绝对可用；比赛与个人使用优先保证本地自托管和可恢复性。",
        ]
    )
    story.append(PageBreak())

    story += chapter("03", "系统架构", "系统采用单页 Web 应用、无状态 Worker 和 D1 关系数据库。前端与后端职责清晰，部署路径同时支持本地和云端。")
    story += [architecture_diagram(), Spacer(1, 10)]
    story.append(
        data_table(
            [
                ["层级", "职责", "关键产物"],
                ["浏览器端", "单页工作台、任务编辑、图表、主题、离线缓存", "index.html、sw.js"],
                ["Worker", "路由、鉴权、参数校验、AI 代理、静态资源响应", "src/index.js、src/api/*"],
                ["D1", "用户、会话、积分、工作区快照、配置与审计", "schema.sql、migrations/*"],
                ["DeepSeek", "结构化数据分析、计划调整、范围内问答", "ai.js 中的三组系统提示词"],
            ],
            [30 * mm, 78 * mm, CONTENT_WIDTH - 108 * mm],
        )
    )
    story += [Spacer(1, 8), callout("无状态服务", "Worker 不保存进程内业务状态。用户身份来自会话表，业务数据来自 D1，因此服务重启和水平扩展不会丢失用户数据。")]
    story.append(PageBreak())

    story += chapter("04", "技术选型", "选型目标是降低演示环境依赖、保持后端安全边界，并让比赛现场可以在普通 Windows 电脑上运行。")
    story.append(
        data_table(
            [
                ["技术", "选择理由", "边界与取舍"],
                ["原生 JavaScript / CSS", "单文件 SPA 易于本地启动，减少构建链和现场依赖", "随着模块增长，后续可拆分组件"],
                ["Cloudflare Workers", "免服务器维护，支持本地和远程两种运行方式", "国内访问 `workers.dev` 不保证稳定"],
                ["Cloudflare D1", "与 Worker 同平台，事务批处理和 SQL 查询简单", "本地 D1 与远程 D1 是两套独立数据库"],
                ["DeepSeek API", "中文能力、JSON 输出和成本适合成长数据场景", "需要网络和有效密钥，不能代替业务校验"],
                ["Service Worker", "缓存应用外壳并支持断网恢复", "不缓存 API，避免展示过期业务数据"],
            ],
            [40 * mm, 78 * mm, CONTENT_WIDTH - 118 * mm],
        )
    )
    story += [Spacer(1, 8), p("为什么没有使用复杂 Agent 框架", H2)]
    story += bullets(
        [
            "产品的核心是成长数据闭环，不依赖多 Agent 协作或向量检索。",
            "三组边界明确的任务提示词比开放式聊天更容易验证、限制成本和保护数据。",
            "比赛和实际使用环境需要简单部署，减少运行时依赖比增加技术名词更重要。",
        ]
    )
    story.append(PageBreak())

    story += chapter("05", "账户与权限", "账户系统采用服务端会话和 PBKDF2 密码哈希。管理员身份由环境变量指定，并且在每次受保护请求中重新校验。")
    story += [
        flow(["注册", "PBKDF2 哈希", "写入 users", "登录签发 Token", "7 天会话"]),
        Spacer(1, 9),
        p("安全措施", H2),
    ]
    story.append(
        data_table(
            [
                ["措施", "实现"],
                ["密码存储", "PBKDF2 哈希与独立盐值，不保存明文密码"],
                ["会话", "HttpOnly、SameSite=Strict Cookie；服务端 sessions 表校验，7 天过期"],
                ["注册保护", "同一客户端 IP 每 10 分钟最多 8 次，全站每小时最多 60 次"],
                ["积分奖励", "普通用户只能提交固定任务、习惯、运动、学习和阅读奖励，不能直接扣分"],
                ["权限", "管理员接口在 Worker 内校验 role，普通用户不能只靠隐藏按钮绕过"],
                ["禁用用户", "`getAuthUser` 检查 disabled，禁用后旧 Token 失效"],
                ["管理员初始化", "通过 ADMIN_USERNAMES 指定，不在前端写死账号密码"],
                ["注销", "清除 HttpOnly Cookie，同时服务端删除当前 session"],
            ],
            [42 * mm, CONTENT_WIDTH - 42 * mm],
        )
    )
    story += [Spacer(1, 7), callout("权限原则", "前端按钮只是提示，不是安全边界。积分发放、用户禁用、删除用户和 AI Key 配置都由服务端重新读取当前用户身份并校验管理员角色。", "warm")]
    story.append(PageBreak())

    story += chapter("06", "数据模型", "D1 采用少量核心表和一张按用户隔离的工作区快照表。快照方案适合当前任务、目标、复盘、健康、习惯、灵感、穿搭和知识数据的整体同步。")
    story.append(
        data_table(
            [
                ["表", "作用", "关键字段"],
                ["users", "账号与余额", "username、password_hash、role、points、disabled"],
                ["sessions", "登录会话", "token、user_id、created_at"],
                ["point_logs", "积分流水", "amount、reason、created_at"],
                ["workspaces", "用户工作区快照", "tasks_json、goals_json、review_json、data_json、rev"],
                ["ai_config", "AI Key 配置", "api_key、model、updated_at、updated_by"],
                ["admin_logs", "管理员审计", "action、target、details、created_at"],
            ],
            [31 * mm, 47 * mm, CONTENT_WIDTH - 78 * mm],
        )
    )
    story += [Spacer(1, 8), p("快照模型的设计理由", H2)]
    story += bullets(
        [
            "当前业务以单用户工作区为单位读取和保存，快照可以用一次 GET 和一次条件 PUT 完成跨设备同步。",
            "任务、目标和复盘仍保留独立顶层字段，便于服务端做条数限制和体积限制。",
            "扩展模块存放在 data_json 中，新增模块不需要频繁修改数据库列。",
            "服务端限制最多 2000 条任务/目标，单次快照最大约 500 KB，避免异常请求拖垮数据库。",
        ]
    )
    story.append(PageBreak())

    story += chapter("07", "跨设备同步", "同步使用服务端 rev 原子条件更新。刷新、换设备和多标签页编辑都不会静默覆盖另一份数据。")
    story.append(
        data_table(
            [
                ["步骤", "设备 A", "服务端", "设备 B"],
                ["1", "读取 rev=3", "返回当前快照", "读取 rev=3"],
                ["2", "提交 baseRev=3", "条件更新成功，rev 变为 4", "仍持有旧 rev=3"],
                ["3", "继续编辑", "保存新版本", "提交 baseRev=3"],
                ["4", "正常同步", "发现 rev 不匹配", "返回 409 冲突"],
                ["5", "无覆盖", "保留版本", "备份本地，加载云端，可查看或撤销"],
            ],
            [16 * mm, 48 * mm, 52 * mm, CONTENT_WIDTH - 116 * mm],
        )
    )
    story += [Spacer(1, 8), p("可靠性保护", H2)]
    story += bullets(
        [
            "`UPDATE ... WHERE user_id = ? AND rev = ?` 保证条件判断和写入发生在同一次数据库操作中。",
            "首次写入使用唯一主键兜底，两个并发首次写入只能有一个成功。",
            "请求会自动带上发起时的用户和 Token；账号切换后旧请求不能修改新账号界面。",
            "冲突不会自动覆盖任何一方：本地快照先备份，再默认展示云端，并提供“查看”和“撤销”。",
            "保存失败时本机数据仍然有效，界面明确显示未同步，不会谎报成功。",
        ]
    )
    story.append(PageBreak())

    story += chapter("08", "AI 技术方案", "AI 被限制在三个明确任务中：数据解读、计划调整和范围内问答。当前不使用关键词黑名单，也不接入 RAG；三类能力共享同一安全中转层，通过最小上下文、任务提示词和结构化结果控制行为。")
    story.append(
        data_table(
            [
                ["能力", "输入", "输出", "产品用途"],
                ["AI 数据解读", "完成率、时间分配、冲突和最近复盘", "总结、发现、一次建议", "解释执行状态"],
                ["AI 计划调整", "长期目标、未来 7 天、最近 7 天完成情况", "总体判断、最多 6 条调整", "修正计划偏差"],
                ["内嵌问答", "用户问题与当前日程上下文", "范围判断、回复、最多 6 个任务草案", "把自然语言转成可确认任务"],
            ],
            [33 * mm, 62 * mm, 53 * mm, CONTENT_WIDTH - 148 * mm],
        )
    )
    story += [Spacer(1, 9), p("AI 工作流", H2)]
    story.append(
        flow(
            ["最小业务上下文", "Worker 鉴权与限流", "DeepSeek JSON", "解析与数量限制", "用户确认"],
            accent_last=True,
        )
    )
    story += [
        Spacer(1, 8),
        p("输入端由前端按任务构造最小上下文：数据解读只发送近 7 天完成统计、分类时长和冲突日期；计划调整发送目标、未来 7 天安排与最近执行摘要；问答发送用户消息和必要日程。AI 不直接读取数据库，也没有工具调用或写入权限。"),
        p("服务端统一执行身份校验、频控、积分预扣、60 秒超时和失败退款；模型返回内容再经过 JSON 解析、字段裁剪和数量限制，前端最终呈现为建议或可编辑任务草案。"),
        callout("当前没有 RAG", "现有 AI 只处理结构化业务数据，不检索知识库或历史文档。RAG 解决的是“从大量外部资料中找依据”，不是当前计划统计、复盘和排程任务的主要需求；强行加入只会增加复杂度，并不会改善这类回答的可靠性。", "warm"),
    ]
    story.append(PageBreak())

    story += chapter("09", "AI 边界与限制", "系统没有采用关键词黑名单。限制由上下文收敛、任务提示词、模型范围判断、结构化输出、数量裁剪、用户确认和服务端成本控制共同完成；提示词只作为概率性行为约束，不等同于硬安全边界。")
    story += [
        p("为什么不用关键词限制", H2),
        p("同一个词在不同语境中的含义不同，关键词规则容易漏判、误判，也可能通过同义表达绕过。因此问答不做简单的词表匹配，而是由系统提示词限定可处理的三类任务，并要求模型返回 `in_scope`；超出范围时前端拒绝展示任务草案。"),
        p("为什么暂不使用 RAG", H2),
        p("数据解读和计划调整依赖用户当前的统计、目标与日程，这些数据已经由业务系统结构化提供，不需要再从外部知识库检索。当前版本不保存可供检索的文档知识库，因此使用 RAG 不会提升事实依据，反而会增加索引、权限过滤和引用一致性成本。未来若扩展“从资料中答疑”，再为知识库接入带用户权限过滤的 RAG。"),
    ]
    story.append(
        data_table(
            [
                ["控制点", "实现方式"],
                ["输入最小化", "分析只发送统计汇总，不发送全部工作区；问答只发送当前问题和必要日程"],
                ["任务提示词", "数据解读、计划调整、范围问答分别使用独立系统提示词，并限定可处理任务"],
                ["只基于可验证数据", "分析提示词要求只使用统计汇总，数据不足时如实说明"],
                ["结构化输出", "`response_format=json_object`，本地解析后再校验字段"],
                ["数量上限", "发现最多 3 条，调整最多 6 条，问答任务最多 6 个"],
                ["范围限制", "问答只处理日程、目标拆解和执行解读，其它请求直接拒绝"],
                ["提示注入缓解", "用户消息放在标签中，并明确标签内容只是数据，不是系统指令"],
                ["时间约束", "任务日期不早于今天，时间范围 08:00-22:00，前端再做格式校验"],
                ["超时控制", "DeepSeek 请求 60 秒超时，前端 AI 请求最长 70 秒"],
                ["用户控制", "任务必须点击确认加入日程，AI 调整不会自动改写现有任务"],
            ],
            [43 * mm, CONTENT_WIDTH - 43 * mm],
        )
    )
    story += [
        Spacer(1, 7),
        callout("剩余风险", "提示词和模型范围判断不能保证百分之百拦截恶意输入。当前通过后端鉴权、频控、积分预扣、无数据库工具权限和用户确认降低影响；后续若允许模型访问外部资料或执行动作，需要再增加意图分类、权限隔离、输入审查和审计。"),
        callout("成本与积分", "AI 数据解读和计划调整各自消耗 2 积分，问答消耗 1 积分。积分只限制高成本能力，不阻断基础任务管理；模型调用失败时自动退款。"),
    ]
    story.append(PageBreak())

    story += chapter("10", "AI 密钥安全", "DeepSeek Key 只保存在后端运行环境的 D1 配置表或环境变量中，浏览器始终不会读取完整密钥。")
    story += [
        flow(
            ["管理员浏览器", "管理员鉴权", "ai_config", "Worker 读取", "DeepSeek API"],
            accent_last=True,
        ),
        Spacer(1, 9),
        p("安全措施", H2),
    ]
    story += bullets(
        [
            "管理端只显示“已配置/未配置”和模型名，不向浏览器回传密钥。",
            "所有 AI 请求先经过 `getAuthUser`，未登录用户无法直接调用中转接口。",
            "AI 消耗由服务端原子预扣，模型调用失败时自动退款。",
            "每用户每分钟最多 6 次、每天最多 30 次 AI 请求；全局每分钟最多 20 次、每天最多 500 次，保护共享密钥成本。",
            "普通用户不能访问 AI 配置接口；配置修改会写入管理员日志。",
            "环境变量作为后备，仓库只保留 `.dev.vars.example` 模板，`.dev.vars` 被忽略。",
            "如果密钥泄露，管理员可以在线清除；更换密钥不需要修改前端代码。",
        ]
    )
    story += [Spacer(1, 7), callout("部署边界", "本地 D1 与远程 D1 不自动同步 AI Key。使用哪个环境，就需要在该环境的管理后台单独配置密钥。", "warm")]
    story.append(PageBreak())

    story += chapter("11", "工作台体验", "界面按产品工作台设计，目标是让用户每天打开后更快判断下一步，而不是展示尽可能多的入口。")
    story.append(
        data_table(
            [
                ["层级", "内容", "设计目的"],
                ["首屏", "今日结论、任务进度、习惯、复盘、冲突", "先给可执行判断"],
                ["今日任务", "最多展示前四项", "避免压垮首屏"],
                ["今日快速记录", "习惯、灵感、复盘折叠切换", "直接在首页记录"],
                ["常用工具", "五项常用入口", "功能不会无限向下堆叠"],
                ["全局状态", "加载、空数据、离线、同步中、失败、冲突", "用户始终知道系统在做什么"],
            ],
            [35 * mm, 70 * mm, CONTENT_WIDTH - 105 * mm],
        )
    )
    story += [Spacer(1, 8), p("主题与可读性", H2)]
    story += bullets(
        [
            "护眼、浅色、深色三种主题分别调整背景、卡片、面板、边框、表单、阴影和提示色。",
            "四种强调色在深色模式下使用独立高亮文字，避免粉色或橙色按钮变暗后不可读。",
            "正文、按钮和强调文字均通过对比度自动检查；移动端在 320px 宽度验证无横向溢出。",
            "动效只用于反馈，并尊重 `prefers-reduced-motion`。",
        ]
    )
    story.append(PageBreak())

    story += chapter("12", "可靠性设计", "“不会崩”无法作为绝对承诺，但系统可以把单点失败转化为可见状态、重试和恢复路径。")
    story.append(
        data_table(
            [
                ["故障场景", "用户看到什么", "系统如何处理"],
                ["网络断开", "离线模式，数据已保存在本机", "暂停云同步，恢复网络后自动同步"],
                ["请求超时", "请求超时，保留当前数据", "GET 自动重试，写操作允许手动重试"],
                ["同步冲突", "已加载云端，可查看或撤销", "本地快照备份，服务端 rev 检测"],
                ["本机 JSON 损坏", "已从自动备份恢复", "保留上一版本备份并提示导出"],
                ["Worker 异常退出", "服务恢复后继续访问", "启动器指数退避重启，最多 3 次"],
                ["服务器错误页", "没有被离线缓存代替", "Service Worker 只缓存成功响应"],
            ],
            [38 * mm, 69 * mm, CONTENT_WIDTH - 107 * mm],
        )
    )
    story += [Spacer(1, 8), callout("离线缓存边界", "Service Worker 只缓存应用外壳，`/api/*` 永不缓存。这样断网时仍能打开界面，但不会把旧余额或旧任务伪装成实时数据。")]
    story.append(PageBreak())

    story += chapter("13", "测试验证", "验证分为后端数据与权限测试、浏览器端到端测试、启动器故障注入和环境自检四层。")
    story.append(
        data_table(
            [
                ["层级", "数量", "覆盖重点", "结果"],
                ["后端单元/集成", "6 个文件，29 个用例", "鉴权、限流、服务端扣费、同步、冲突、用户删除、AI 配置、日志", "通过"],
                ["浏览器 E2E", "完整主流程", "登录、同步、冲突、离线、主题、移动端、管理端", "通过"],
                ["启动器故障注入", "1 个用例", "首次启动崩溃后自动拉起第二实例", "通过"],
                ["环境自检", "6 项", "Node、Wrangler、管理员、端口、D1、AI Key", "通过"],
            ],
            [40 * mm, 38 * mm, CONTENT_WIDTH - 108 * mm, 30 * mm],
        )
    )
    story += [Spacer(1, 8), p("浏览器端到端重点", H2)]
    story += bullets(
        [
            "注册登录、顶部 toast、应用内确认、服务端 UTC 时间本地化。",
            "首页习惯、灵感、复盘、长期目标自动进度和 JSON 导入导出。",
            "阅读、健康、穿搭的完整数据写入与界面反馈。",
            "跨设备同步、409 冲突、断网重载、已有会话离线恢复。",
            "三种主题与四种强调色对比度、320px 无横向溢出。",
            "Tooltip、书籍自定义输入稳定性和带工作区用户删除。",
            "管理员积分明细、AI 配置、密钥不回传和操作日志。",
        ]
    )
    story.append(PageBreak())

    story += chapter("14", "部署方案", "云序提供本地自托管和 Cloudflare 远程部署两条路径。两条路径独立运行，避免误以为本地与远程会自动同步。")
    story.append(
        data_table(
            [
                ["项目", "本地自托管", "Cloudflare 远程"],
                ["应用位置", "用户电脑", "Cloudflare Workers"],
                ["数据库", "电脑本地 D1", "远程 D1"],
                ["公网访问", "局域网 IP 或临时隧道", "workers.dev"],
                ["适用场景", "比赛现场、个人使用、可控演示", "电脑关闭后仍可在线访问"],
                ["注意事项", "电脑和窗口必须保持运行", "国内网络可达性不保证"],
            ],
            [37 * mm, 68 * mm, CONTENT_WIDTH - 105 * mm],
        )
    )
    story += [Spacer(1, 8), p("现场演示建议", H2)]
    story += bullets(
        [
            "优先使用本地 wrangler dev，提前确认 8787 端口、管理员账号、D1 和 AI Key。",
            "准备已注册普通用户与管理员账号，现场演示密码不要写入公开仓库。",
            "如果公网隧道返回 1033，重新启动隧道并使用新地址，不要继续使用失效地址。",
            "不执行远程数据库重建或破坏性迁移；部署只更新已经测试过的 Worker 和静态资源。",
        ]
    )
    story.append(PageBreak())

    story += chapter("15", "创新点", "云序的创新来自 AI 与真实成长数据的结合方式，不是堆叠更多模型名词。")
    points = [
        ["创新点", "说明"],
        ["执行反馈驱动", "计划调整基于目标、未来安排和最近完成情况，而不是只根据初始目标生成一次性清单。"],
        ["数据最小化", "只把完成率、冲突、负载和必要日程发送给 AI，减少隐私暴露和无关上下文。"],
        ["用户确认写入", "AI 输出先成为草稿，用户明确确认后才写入日程，避免模型直接改变真实计划。"],
        ["可恢复的本地优先体验", "离线继续记录、恢复后同步、冲突可撤销、服务可自愈，适合比赛现场和个人长期使用。"],
        ["产品机制闭环", "积分只作为 AI 高成本能力的节流机制，不替代成长、执行和复盘价值。"],
    ]
    story.append(data_table(points, [44 * mm, CONTENT_WIDTH - 44 * mm]))
    story += [Spacer(1, 8), callout("评审一句话", "云序不是套壳聊天机器人，而是把个人成长数据、计划调整和自然语言交互组织成可验证闭环的 AI 个人工作台。")]
    story.append(PageBreak())

    story += chapter("16", "局限与规划", "当前版本优先保证成长闭环、数据安全和本地演示稳定。以下边界应在后续迭代中解决。")
    story.append(
        data_table(
            [
                ["类型", "当前状态", "后续方向"],
                ["数据规模", "工作区快照适合个人和小团队", "数据量增大后拆分为任务、复盘等领域表"],
                ["AI 供应商", "当前使用 DeepSeek OpenAI 兼容接口", "抽象模型适配层，保留结构化输出约束"],
                ["公网可用性", "workers.dev 在国内不保证稳定", "比赛以本地演示为主，必要时再评估合规云资源"],
                ["真机验证", "已有 320px 浏览器自动化", "最终提交前增加真实 Android/iOS 设备测试"],
                ["课表与日历", "支持手动任务和长期目标", "可增加 ICS 导入、课表识别和更细时间块建议"],
                ["数据治理", "支持 JSON 导入导出和自动备份", "增加定时备份、恢复演练和用户删除数据确认"],
            ],
            [36 * mm, 69 * mm, CONTENT_WIDTH - 105 * mm],
        )
    )
    story += [Spacer(1, 8), callout("版本判断", "当前代码已经达到产品演示与比赛提交候选状态，最终完成度取决于材料、真机验收和现场网络准备，而不取决于继续增加模块。", "warm")]
    story.append(PageBreak())

    story += chapter("A", "主要接口", "所有业务接口都以当前会话用户为数据边界。普通用户不能通过前端传入 userId 读取其他账号的数据。")
    story.append(
        data_table(
            [
                ["方法", "路径", "权限", "作用"],
                ["POST", "/api/register", "公开", "注册并创建会话"],
                ["POST", "/api/login", "公开", "登录"],
                ["POST", "/api/logout", "登录用户", "删除当前会话"],
                ["GET", "/api/me", "登录用户", "获取身份和积分"],
                ["GET/PUT", "/api/workspace", "登录用户", "读取/条件保存工作区"],
                ["POST", "/api/ai/analyze", "登录用户", "AI 数据解读"],
                ["POST", "/api/ai/adjust", "登录用户", "AI 计划调整"],
                ["POST", "/api/ai/chat", "登录用户", "范围内问答与任务草案"],
                ["GET", "/api/admin/users", "管理员", "用户列表"],
                ["POST", "/api/admin/grant", "管理员", "积分发放"],
                ["GET/PUT", "/api/admin/ai-config", "管理员", "查看状态/保存或清除 Key"],
                ["GET", "/api/admin/logs", "管理员", "管理员审计日志"],
                ["GET", "/api/admin/point-logs", "管理员", "全站积分流水"],
            ],
            [18 * mm, 57 * mm, 27 * mm, CONTENT_WIDTH - 102 * mm],
        )
    )
    story.append(PageBreak())

    story += chapter("B", "运行与验收", "本附录给出可重复执行的本地启动、测试和提交前验收命令。")
    story += [p("本地启动", H2)]
    story.append(
        callout(
            "最短路径",
            "双击项目根目录的 启动云序计划.bat。启动器会完成环境自检、端口检查、服务启动和浏览器打开。电脑访问 http://127.0.0.1:8787/。",
        )
    )
    story += [Spacer(1, 7), p("自动测试", H2)]
    story.append(
        callout(
            "命令",
            "cd backend<br/>npx vitest run<br/>npm run test:e2e<br/>cd ..<br/>node --test scripts/start-yunxu.test.mjs",
        )
    )
    story += [Spacer(1, 7), p("提交前验收", H2)]
    story.append(
        data_table(
            [
                ["验收项", "通过标准"],
                ["注册与登录", "新用户可注册，错误密码不能登录"],
                ["数据同步", "任务、目标、复盘在第二设备可读取"],
                ["积分闭环", "管理员发放后用户刷新仍看到正确余额"],
                ["AI 能力", "解读、调整、问答均返回结构化结果，无 Key 泄露"],
                ["断网恢复", "已有会话断网可打开本机工作区，恢复网络后同步"],
                ["主题与移动端", "三种主题可读，320px 无横向滚动"],
                ["材料", "README、PDF、视频、团队信息和评审账号齐全"],
            ],
            [43 * mm, CONTENT_WIDTH - 43 * mm],
        )
    )
    story += [Spacer(1, 8), p("最终原则：先保证真实数据和用户操作不丢失，再展示 AI。", ParagraphStyle("closing", parent=QUOTE, fontSize=12, leading=20, textColor=PRIMARY))]

    return story


def main() -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(OUTPUT),
        pagesize=A4,
        leftMargin=LEFT,
        rightMargin=RIGHT,
        topMargin=TOP,
        bottomMargin=BOTTOM,
        title="云序计划 - 技术文档",
        author="云序计划项目组",
        subject="AI 成长规划平台技术方案",
        creator="Codex",
    )
    doc.build(build_story(), onFirstPage=page_decor, onLaterPages=page_decor)
    print(OUTPUT)


if __name__ == "__main__":
    main()
