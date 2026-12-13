#!/usr/bin/env python3
"""Build the Hindsight demo video and the 3:2 Devpost thumbnail.

The video is assembled from real screenshots of the deployed Forge app running
on a Jira Cloud site, with slow Ken Burns motion, cross fades and a caption band.
Text slides are rendered with Pillow so they stay crisp at 1600x900.
"""

import math
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1600, 900
FPS = 30
CAPTION_H = 118
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
]
FONT_PATH = next((path for path in FONT_CANDIDATES if os.path.exists(path)), None)

HERE = Path(__file__).resolve().parent.parent
SHOTS = HERE / "docs" / "shots"
BUILD = HERE / "docs" / "build"
OUT_MP4 = HERE / "docs" / "demo.mp4"
OUT_THUMB = SHOTS / "thumbnail.png"

INK = (18, 32, 58)
INK_SOFT = (61, 75, 99)
MUTED = (107, 120, 144)
ACCENT = (75, 70, 214)
ACCENT_2 = (139, 92, 246)
PAPER = (247, 248, 251)
WHITE = (255, 255, 255)


def font(size, mono=False):
    return ImageFont.truetype(FONT_PATH, size)


def gradient(size, top=(24, 28, 58), bottom=(58, 42, 124)):
    width, height = size
    image = Image.new("RGB", (1, height))
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        draw.point(
            (0, y),
            (
                int(top[0] + (bottom[0] - top[0]) * ratio),
                int(top[1] + (bottom[1] - top[1]) * ratio),
                int(top[2] + (bottom[2] - top[2]) * ratio),
            ),
        )
    return image.resize((width, height))


def wrap(draw, text, typeface, max_width):
    words = text.split()
    lines, current = [], ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if draw.textlength(candidate, font=typeface) <= max_width:
            current = candidate
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def text_slide(kicker, title, body_lines, accent=ACCENT):
    image = Image.new("RGB", (W, H), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rectangle([0, 0, 14, H], fill=accent)

    draw.text((96, 120), kicker.upper(), font=font(24), fill=accent)
    title_font = font(66)
    y = 170
    for line in wrap(draw, title, title_font, W - 220):
        draw.text((96, y), line, font=title_font, fill=INK)
        y += 82

    y += 28
    body_font = font(32)
    for entry in body_lines:
        if entry.startswith("- "):
            draw.ellipse([104, y + 14, 116, y + 26], fill=accent)
            for index, line in enumerate(wrap(draw, entry[2:], body_font, W - 300)):
                draw.text((140, y), line, font=body_font, fill=INK_SOFT)
                y += 46
            y += 6
        else:
            for line in wrap(draw, entry, body_font, W - 300):
                draw.text((100, y), line, font=body_font, fill=INK_SOFT)
                y += 46
            y += 10
    return image


def title_slide():
    image = gradient((W, H))
    gloss = Image.new("RGB", (W, H))
    gdraw = ImageDraw.Draw(gloss)
    for radius in range(620, 0, -8):
        alpha = int(26 * (1 - radius / 620))
        color = (255, 255, 255)
        gdraw.ellipse([1500 - radius, -180 - radius // 2, 1500 + radius, -180 + radius], fill=color if alpha else color)
    image = Image.blend(image, gloss, 0.12)

    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle([96, 210, 176, 290], radius=20, fill=(255, 255, 255))
    draw.text((112, 222), "H", font=font(54), fill=(70, 62, 200))

    draw.text((96, 330), "Hindsight", font=font(112), fill=WHITE)
    draw.text((100, 470), "Context before you decide again", font=font(40), fill=(214, 214, 245))
    draw.text(
        (100, 540),
        "Decision memory for Jira  ·  Atlassian Forge",
        font=font(28),
        fill=(170, 170, 220),
    )
    draw.text(
        (100, 760),
        "Codegeist 2026  ·  Build with context. Ship with confidence.",
        font=font(26),
        fill=(150, 150, 205),
    )
    return image


def frame_slide(path, caption_title, caption_body, zoom_from=1.0, zoom_to=1.035):
    """One screenshot with a caption band; returns a function of progress -> Image."""
    source = Image.open(path).convert("RGB")
    band = H - CAPTION_H
    scale = max(W / source.width, band / source.height)
    base = source.resize((int(source.width * scale) + 1, int(source.height * scale) + 1), Image.LANCZOS)

    def render(progress):
        zoom = zoom_from + (zoom_to - zoom_from) * progress
        crop_w = int(W / zoom)
        crop_h = int(band / zoom)
        crop_w = min(crop_w, base.width)
        crop_h = min(crop_h, base.height)
        left = (base.width - crop_w) // 2
        top = int((base.height - crop_h) * 0.32)
        tile = base.crop((left, top, left + crop_w, top + crop_h)).resize((W, band), Image.LANCZOS)

        canvas = Image.new("RGB", (W, H), WHITE)
        canvas.paste(tile, (0, 0))
        draw = ImageDraw.Draw(canvas)
        draw.rectangle([0, band, W, H], fill=(20, 26, 44))
        draw.rectangle([0, band, 6, H], fill=ACCENT_2)
        draw.text((34, band + 22), caption_title, font=font(30), fill=WHITE)
        draw.text((34, band + 68), caption_body, font=font(21), fill=(168, 176, 200))
        return canvas

    return render


def static(image):
    return lambda progress: image


def ken_burns(image, zoom_from=1.0, zoom_to=1.03):
    """Slow zoom for text slides."""
    base = image

    def render(progress):
        zoom = zoom_from + (zoom_to - zoom_from) * progress
        width = int(W * zoom)
        height = int(H * zoom)
        scaled = base.resize((width, height), Image.LANCZOS)
        left = (width - W) // 2
        top = (height - H) // 2
        return scaled.crop((left, top, left + W, top + H))

    return render


SLIDES = [
    (static(title_slide()), 4.5),
    (
        ken_burns(
            text_slide(
                "the problem",
                "Teams re-decide what they already settled.",
                [
                    "- The decision lives in comment 14 of an issue closed four months ago.",
                    "- New people cannot tell whether an idea was never tried, or deliberately declined.",
                    "- Jira search finds the ticket. It does not find the reasoning.",
                ],
            )
        ),
        7.0,
    ),
    (
        frame_slide(
            SHOTS / "panel.png",
            "Any issue → Apps → Hindsight",
            "A closed issue already answered this question, with the sentence that settled it.",
            1.0,
            1.06,
        ),
        9.0,
    ),
    (
        frame_slide(
            SHOTS / "panel.png",
            "Every match explains itself",
            "Shared terms, labels and component behind each percentage — no black box, no LLM.",
            1.10,
            1.03,
        ),
        7.0,
    ),
    (
        ken_burns(
            text_slide(
                "one click",
                "Write the context back.",
                [
                    "Hindsight posts a note on the issue, citing the earlier decision and the related work:",
                    "",
                    "> We decided to store an idempotency key per capture attempt and reject the second call with 409.",
                    "",
                    "Readable by the next person, in the place they will actually look.",
                ],
                accent=ACCENT_2,
            )
        ),
        7.0,
    ),
    (
        frame_slide(
            SHOTS / "ledger.png",
            "Project page: the decision ledger",
            "Every decision in the project, searchable by kind, person or issue — built from comments and resolutions.",
            1.0,
            1.05,
        ),
        8.5,
    ),
    (
        frame_slide(
            SHOTS / "clusters.png",
            "Duplicate clusters",
            "Issues that say nearly the same thing, grouped transitively so a team can collapse them.",
            1.0,
            1.05,
        ),
        6.5,
    ),
    (
        frame_slide(
            SHOTS / "knowledge.png",
            "Who would have to be asked",
            "Knowledge concentration per component: single-owner areas are flagged before the person leaves.",
            1.0,
            1.05,
        ),
        6.5,
    ),
    (
        ken_burns(
            text_slide(
                "under the hood",
                "A pure engine, tested and Forge-native.",
                [
                    "- 166 unit tests on the analysis engine (node:test), green in GitHub Actions.",
                    "- TF-IDF similarity with English and Korean tokenisation, decision extraction in both languages.",
                    "- Runs as the signed-in user through Forge; no external calls, a 10-minute KVS cache, two explicit write actions.",
                    "- Sample project built in, so an empty Jira still shows the product.",
                ],
            )
        ),
        8.0,
    ),
    (
        ken_burns(
            text_slide(
                "install",
                "Try it on your site.",
                [
                    "Installation link and demo video are on the Devpost submission.",
                    "Source: github.com/kim006z/hindsight  ·  MIT licence",
                    "",
                    "Built for Codegeist 2026 — Apps for Software Teams.",
                ],
                accent=ACCENT,
            ),
            zoom_from=1.03,
            zoom_to=1.0,
        ),
        6.5,
    ),
]


def build_frames():
    BUILD.mkdir(parents=True, exist_ok=True)
    for old in BUILD.glob("*.png"):
        old.unlink()

    index = 0
    previous = None
    fade = 12  # frames of cross fade

    for render, seconds in SLIDES:
        total = int(seconds * FPS)
        for frame_index in range(total):
            progress = frame_index / max(1, total - 1)
            current = render(progress)

            if previous is not None and frame_index < fade:
                alpha = (frame_index + 1) / (fade + 1)
                current = Image.blend(previous, current, alpha)

            current.save(BUILD / f"f{index:05d}.png", optimize=False)
            index += 1

        previous = render(1.0)

    return index


def encode(frames):
    command = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-framerate",
        str(FPS),
        "-i",
        str(BUILD / "f%05d.png"),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "20",
        "-preset",
        "medium",
        "-movflags",
        "+faststart",
        str(OUT_MP4),
    ]
    subprocess.run(command, check=True)
    print(f"video: {OUT_MP4} ({frames} frames, {frames / FPS:.1f}s)")


def thumbnail():
    source = Image.open(SHOTS / "panel.png").convert("RGB")
    target_w, target_h = 1350, 900
    scale = max(target_w / source.width, target_h / source.height)
    resized = source.resize((int(source.width * scale), int(source.height * scale)), Image.LANCZOS)
    left = (resized.width - target_w) // 2
    top = int((resized.height - target_h) * 0.25)
    canvas = resized.crop((left, top, left + target_w, top + target_h))

    shade = Image.new("RGBA", (target_w, target_h), (10, 14, 30, 0))
    sdraw = ImageDraw.Draw(shade)
    sdraw.rectangle([0, target_h - 210, target_w, target_h], fill=(12, 16, 34, 216))
    canvas = Image.alpha_composite(canvas.convert("RGBA"), shade).convert("RGB")

    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle([52, target_h - 178, 108, target_h - 122], radius=12, fill=(255, 255, 255))
    draw.text((64, target_h - 172), "H", font=font(40), fill=(70, 62, 200))
    draw.text((124, target_h - 180), "Hindsight", font=font(52), fill=WHITE)
    draw.text(
        (54, target_h - 96),
        "Decision memory for Jira — the answer before you re-decide",
        font=font(28),
        fill=(198, 202, 230),
    )
    draw.text(
        (54, target_h - 56),
        "Atlassian Forge  ·  Codegeist 2026  ·  Apps for Software Teams",
        font=font(22),
        fill=(150, 156, 190),
    )

    canvas.save(OUT_THUMB)
    print(f"thumbnail: {OUT_THUMB} ({canvas.width}x{canvas.height})")


def main():
    frames = build_frames()
    encode(frames)
    thumbnail()
    return 0


if __name__ == "__main__":
    sys.exit(main())
