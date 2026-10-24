from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output" / "video"
WIDTH, HEIGHT = 1920, 1080

DARK = "#0F1815"
DARK_2 = "#18231F"
PANEL = "#1D2B25"
GREEN = "#2FB58A"
GREEN_LIGHT = "#79DFB9"
INK = "#EDF5F0"
MUTED = "#A5B9AE"
LINE = "#31453B"
PINK = "#EC6D98"

FONT_REGULAR = r"C:\Windows\Fonts\msyh.ttc"
FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"


def font(size: int, bold=False) -> ImageFont.FreeTypeFont:
    path = FONT_BOLD if bold else FONT_REGULAR
    return ImageFont.truetype(path, size, index=0)


def canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGB", (WIDTH, HEIGHT), DARK)
    draw = ImageDraw.Draw(image)
    draw.ellipse((1510, -220, 2050, 320), fill="#213E33")
    draw.ellipse((1640, -80, 1920, 200), fill=GREEN)
    draw.rectangle((100, 930, 300, 938), fill=GREEN)
    draw.text((100, 970), "云序计划  /  YUNXU PLAN", font=font(24, True), fill=MUTED)
    return image, draw


def centered(draw, y, text, text_font, fill=INK):
    box = draw.textbbox((0, 0), text, font=text_font)
    x = (WIDTH - (box[2] - box[0])) / 2
    draw.text((x, y), text, font=text_font, fill=fill)


def wrap_lines(draw, text, text_font, max_width):
    lines, current = [], ""
    for char in text:
        candidate = current + char
        if draw.textbbox((0, 0), candidate, font=text_font)[2] <= max_width:
            current = candidate
        else:
            lines.append(current)
            current = char
    if current:
        lines.append(current)
    return lines


def save_title() -> None:
    image, draw = canvas()
    draw.text((100, 210), "YUNXU PLAN  /  PROJECT DEMO", font=font(28, True), fill=GREEN_LIGHT)
    draw.text((96, 285), "云序计划", font=font(126, True), fill=INK)
    draw.text((100, 455), "AI 驱动的个人成长与计划管理平台", font=font(46), fill="#C9E2D7")
    draw.text((100, 575), "目标不再是静态清单，计划会跟随真实执行持续调整。", font=font(30), fill=MUTED)
    draw.text((100, 820), "项目演示  |  2026", font=font(24), fill=MUTED)
    image.save(OUTPUT / "00-片头.png")


def save_positioning() -> None:
    image, draw = canvas()
    draw.text((100, 150), "01  项目概述", font=font(28, True), fill=GREEN_LIGHT)
    draw.text((100, 220), "不是缺一个清单", font=font(72, True), fill=INK)
    draw.text((100, 320), "而是缺一个会调整的计划", font=font(72, True), fill=GREEN_LIGHT)
    draw.text((100, 475), "常见计划工具记录任务，却很少根据执行偏差持续修正。", font=font(34), fill=MUTED)
    draw.text((100, 540), "云序把目标、执行、复盘和 AI 调整连成闭环。", font=font(34), fill=MUTED)
    cards = [
        ("目标", "有明确方向"),
        ("执行", "产生真实数据"),
        ("调整", "根据偏差优化"),
    ]
    x_positions = [100, 670, 1240]
    for (title, body), x in zip(cards, x_positions):
        draw.rounded_rectangle((x, 680, x + 500, 820), 28, fill=PANEL, outline=LINE, width=3)
        draw.text((x + 36, 710), title, font=font(40, True), fill=INK)
        draw.text((x + 36, 770), body, font=font(24), fill=MUTED)
    image.save(OUTPUT / "01-项目概述.png")


def save_loop() -> None:
    image, draw = canvas()
    draw.text((100, 150), "02  核心闭环", font=font(28, True), fill=GREEN_LIGHT)
    draw.text((100, 220), "让计划随着行动持续进化", font=font(66, True), fill=INK)
    labels = ["用户目标", "AI 生成计划", "执行记录", "成长复盘", "AI 调整"]
    box_w, box_h, gap = 292, 170, 58
    start_x = 110
    y = 500
    for index, label in enumerate(labels):
        x = start_x + index * (box_w + gap)
        fill = GREEN if index == len(labels) - 1 else "#203C31"
        text_fill = DARK if index == len(labels) - 1 else INK
        draw.rounded_rectangle((x, y, x + box_w, y + box_h), 26, fill=fill, outline=LINE, width=2)
        lines = label.split(" ")
        if len(lines) == 1:
            centered_x = x + box_w / 2
            box = draw.textbbox((0, 0), label, font=font(32, True))
            draw.text((centered_x - (box[2] - box[0]) / 2, y + 62), label, font=font(32, True), fill=text_fill)
        else:
            for line_index, line in enumerate(lines):
                box = draw.textbbox((0, 0), line, font=font(30, True))
                draw.text((x + (box_w - (box[2] - box[0])) / 2, y + 45 + line_index * 44), line, font=font(30, True), fill=text_fill)
        if index < len(labels) - 1:
            draw.text((x + box_w + 9, y + 58), "→", font=font(38, True), fill=GREEN_LIGHT)
    draw.text((260, 760), "执行数据 → 复盘结论 → 计划调整", font=font(32), fill=MUTED)
    image.save(OUTPUT / "02-成长闭环.png")


def save_architecture() -> None:
    image, draw = canvas()
    draw.text((100, 150), "03  技术实现", font=font(28, True), fill=GREEN_LIGHT)
    draw.text((100, 220), "简单架构，完整数据闭环", font=font(66, True), fill=INK)
    nodes = [
        ("浏览器端", "原生 Web / 离线外壳"),
        ("Cloudflare Worker", "鉴权 / API / AI 中转"),
        ("Cloudflare D1", "账户 / 积分 / 工作区快照"),
    ]
    x_positions = [110, 675, 1240]
    for (title, body), x in zip(nodes, x_positions):
        draw.rounded_rectangle((x, 455, x + 485, 675), 28, fill=PANEL, outline=LINE, width=3)
        draw.text((x + 35, 495), title, font=font(32, True), fill=INK)
        draw.text((x + 35, 565), body, font=font(24), fill=MUTED)
    draw.text((605, 525), "→", font=font(46, True), fill=GREEN_LIGHT)
    draw.text((1170, 525), "→", font=font(46, True), fill=GREEN_LIGHT)
    draw.rounded_rectangle((110, 745, 1725, 850), 22, fill="#203C31", outline=LINE, width=2)
    draw.text((145, 770), "DeepSeek：结构化数据解读 / 计划调整 / 范围内问答", font=font(30, True), fill=GREEN_LIGHT)
    image.save(OUTPUT / "03-技术架构.png")


def save_features() -> None:
    image, draw = canvas()
    draw.text((100, 120), "04  功能亮点", font=font(28, True), fill=GREEN_LIGHT)
    draw.text((100, 185), "一个工作台完成成长闭环", font=font(64, True), fill=INK)
    features = [
        ("今日结论", "先回答今天该做什么"),
        ("AI 数据解读", "让统计变成可执行建议"),
        ("AI 计划调整", "根据执行偏差重排计划"),
        ("跨设备同步", "同一账号读取同一份数据"),
        ("管理员闭环", "积分发放与操作审计"),
        ("离线恢复", "断网保存，联网后恢复同步"),
    ]
    for index, (title, body) in enumerate(features):
        col, row = index % 3, index // 3
        x = 100 + col * 590
        y = 345 + row * 245
        draw.rounded_rectangle((x, y, x + 535, y + 190), 28, fill=PANEL, outline=LINE, width=3)
        draw.text((x + 32, y + 30), title, font=font(34, True), fill=INK)
        draw.text((x + 32, y + 92), body, font=font(24), fill=MUTED)
    image.save(OUTPUT / "04-功能亮点.png")


def save_ending() -> None:
    image, draw = canvas()
    centered(draw, 265, "让计划跟随行动持续进化", font(72, True), INK)
    centered(draw, 390, "云序计划", font(42, True), GREEN_LIGHT)
    centered(draw, 510, "谢谢各位评委老师", font(30), MUTED)
    draw.rounded_rectangle((785, 690, 1135, 698), 4, fill=GREEN)
    image.save(OUTPUT / "99-片尾.png")


def save_subtitles() -> None:
    cues = [
        ("00:00:00,000", "00:00:07,500", "大家好，我们是云序计划团队。"),
        ("00:00:07,500", "00:00:15,000", "云序是一套 AI 驱动的个人成长与计划管理平台。"),
        ("00:00:15,000", "00:00:23,000", "它解决计划制定后，无法根据真实执行情况持续调整的问题。"),
        ("00:00:23,000", "00:00:31,000", "系统把目标、任务、执行记录、复盘和 AI 调整连成闭环。"),
        ("00:00:31,000", "00:00:40,000", "首页首先回答今天该做什么，而不是堆叠功能入口。"),
        ("00:00:40,000", "00:00:50,000", "任务支持日期、时间、分类和长期目标关联。"),
        ("00:00:50,000", "00:01:00,000", "习惯、灵感和今日复盘可以直接在首页完成。"),
        ("00:01:00,000", "00:01:15,000", "系统先做确定性统计，再将结构化数据交给 AI 解读。"),
        ("00:01:15,000", "00:01:30,000", "AI 返回总结、关键发现和可执行建议。"),
        ("00:01:30,000", "00:02:05,000", "计划调整会读取长期目标、未来安排和近期完成情况。"),
        ("00:02:05,000", "00:02:20,000", "调整建议可以复制，并同步到云序助手聊天记录。"),
        ("00:02:20,000", "00:02:35,000", "自然语言问答只处理计划、执行和复盘相关任务。"),
        ("00:02:35,000", "00:03:00,000", "模型生成的日程必须由用户确认后才会写入。"),
        ("00:03:00,000", "00:03:20,000", "管理员权限完全在服务端校验。"),
        ("00:03:20,000", "00:03:45,000", "积分余额和发放流水在同一次数据库操作中写入。"),
        ("00:03:45,000", "00:04:15,000", "前端使用原生 Web，后端运行在 Cloudflare Workers。"),
        ("00:04:15,000", "00:04:40,000", "D1 保存账户和成长数据，DeepSeek 通过后端安全中转。"),
        ("00:04:40,000", "00:05:05,000", "AI 请求强制 JSON 输出，并限制字段和任务数量。"),
        ("00:05:05,000", "00:05:30,000", "DeepSeek Key 只保存在后端，前端不会读取完整密钥。"),
        ("00:05:30,000", "00:05:55,000", "工作区通过版本号做条件更新，旧版本写入返回冲突。"),
        ("00:05:55,000", "00:06:20,000", "断网时可以继续记录，恢复网络后自动同步。"),
        ("00:06:20,000", "00:06:40,000", "项目包含后端测试、浏览器端到端测试和启动恢复测试。"),
        ("00:06:40,000", "00:07:05,000", "团队负责需求取舍、数据边界、权限规则和最终验收。"),
        ("00:07:05,000", "00:07:20,000", "AI 辅助编码与设计，但不能替代团队对结果负责。"),
        ("00:07:20,000", "00:07:30,000", "让计划跟随行动持续进化，谢谢各位评委老师。"),
    ]
    blocks = []
    for index, (start, end, text) in enumerate(cues, 1):
        blocks.append(f"{index}\n{start} --> {end}\n{text}\n")
    (OUTPUT / "云序计划-字幕.srt").write_text("\n".join(blocks), encoding="utf-8")


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    save_title()
    save_positioning()
    save_loop()
    save_architecture()
    save_features()
    save_ending()
    save_subtitles()
    print(OUTPUT)


if __name__ == "__main__":
    main()
