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
    draw.text((100, 820), "叁壹贰工坊  |  PROJECT DEMO  |  2026", font=font(24), fill=MUTED)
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
    draw.text((100, 185), "一个工作台管理完整成长过程", font=font(64, True), fill=INK)
    features = [
        ("计划与复盘", "目标、任务、习惯与每日复盘"),
        ("知识积累", "每日英语、视觉灵感与阅读"),
        ("健康管理", "运动、饮食与近 7 天趋势"),
        ("穿搭助手", "衣柜、天气、场景与活动评分"),
        ("AI 计划反馈", "数据解读、计划调整与问答"),
        ("数据与同步", "备份恢复、跨端同步与离线记录"),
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
    centered(draw, 450, "叁壹贰工坊", font(28, True), MUTED)
    centered(draw, 510, "谢谢各位评委老师", font(30), MUTED)
    draw.rounded_rectangle((785, 690, 1135, 698), 4, fill=GREEN)
    image.save(OUTPUT / "99-片尾.png")


def save_subtitles() -> None:
    cues = [
        ("00:00:00,000", "00:00:10,000", "大家好，我们是叁壹贰工坊。"),
        ("00:00:10,000", "00:00:24,000", "我们想做的不是又一个待办清单，"),
        ("00:00:24,000", "00:00:40,000", "而是一个能从计划、执行和记录里持续给反馈的个人成长工作台。"),
        ("00:00:40,000", "00:00:55,000", "很多工具能列出任务，但计划被打乱以后，往往就只剩下一串没完成。"),
        ("00:00:55,000", "00:01:10,000", "云序把目标、任务、习惯、复盘和各种成长记录放在同一个工作台。"),
        ("00:01:10,000", "00:01:25,000", "它不只记结果，也会看完成率、时间分配和任务冲突。"),
        ("00:01:25,000", "00:01:40,000", "AI 再根据这些真实数据，参与分析和下一步计划调整。"),
        ("00:01:40,000", "00:01:55,000", "首页首先回答今天先做什么，并给出任务进度、习惯和复盘状态。"),
        ("00:01:55,000", "00:02:10,000", "习惯、灵感以及今日复盘，可以直接在首页完成。"),
        ("00:02:10,000", "00:02:25,000", "任务可以查看详情，修改日期、时间、分类和关联目标。"),
        ("00:02:25,000", "00:02:40,000", "时间冲突会提醒，长期目标进度由关联任务和里程碑自动计算。"),
        ("00:02:40,000", "00:02:55,000", "成长复盘支持昨天、近七天和近三十天的执行统计。"),
        ("00:02:55,000", "00:03:05,000", "数据不足时会明确提示，不会把一个异常值说成长期趋势。"),
        ("00:03:05,000", "00:03:20,000", "知识积累包含每日英语、视觉灵感和阅读书架。"),
        ("00:03:20,000", "00:03:35,000", "阅读可以记录页数、笔记、标签、分类和阅读统计。"),
        ("00:03:35,000", "00:03:47,000", "健康模块支持运动模板、饮食记录和近七天趋势。"),
        ("00:03:47,000", "00:04:00,000", "穿搭助手会按气温、天气、场景和活动强度给出规则评分。"),
        ("00:04:00,000", "00:04:10,000", "数据可以按类别导出，也支持合并导入和跨设备同步。"),
        ("00:04:10,000", "00:04:20,000", "页面提供护眼、浅色、深色主题和独立移动端导航。"),
        ("00:04:20,000", "00:04:32,000", "AI 数据解读会给出总结、关键发现和可执行建议。"),
        ("00:04:32,000", "00:04:45,000", "结果可以写入今日复盘，但写入前仍然由用户确认。"),
        ("00:04:45,000", "00:05:00,000", "计划调整会结合长期目标、未来安排和近期完成情况。"),
        ("00:05:00,000", "00:05:10,000", "建议可以复制，但不会自动改掉现有任务。"),
        ("00:05:10,000", "00:05:20,000", "云序助手只处理计划、执行和复盘相关问题。"),
        ("00:05:20,000", "00:05:30,000", "生成任务先作为草案，用户确认后才写入日程。"),
        ("00:05:30,000", "00:05:45,000", "账户、积分和管理操作都由服务端校验并记录。"),
        ("00:05:45,000", "00:06:00,000", "前端是原生 Web，后端运行在 Cloudflare Workers。"),
        ("00:06:00,000", "00:06:15,000", "D1 保存账号和成长数据，不同账号之间相互隔离。"),
        ("00:06:15,000", "00:06:28,000", "AI 使用最小输入、独立任务边界和强制 JSON 输出。"),
        ("00:06:28,000", "00:06:40,000", "后端负责鉴权、频率限制、积分预扣和失败退款。"),
        ("00:06:40,000", "00:06:53,000", "同步使用版本号检测冲突，不会让旧请求直接覆盖新数据。"),
        ("00:06:53,000", "00:07:05,000", "断网时仍可记录，恢复网络后再同步并明确显示状态。"),
        ("00:07:05,000", "00:07:20,000", "后端和浏览器的自动化测试覆盖了登录、积分、同步和异常流程。"),
        ("00:07:20,000", "00:07:35,000", "项目负责人承担核心开发，两位成员参与项目构建、测试维护与改进建议。"),
        ("00:07:35,000", "00:07:45,000", "让计划跟着行动一起调整，谢谢各位评委老师。"),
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
