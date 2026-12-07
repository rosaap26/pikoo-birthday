"""
Pure-Python ISO/IEC 18004 QR Code Generator & Birthday Card Styler
Generates a high-contrast, phone-scannable burgundy-on-cream QR poster PNG.

Usage:
    python generate_qr.py "https://username.github.io/pikoo-birthday/"
"""

import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


# GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
GF_EXP = [0] * 512
GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    GF_EXP[_i] = _x
    GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    GF_EXP[_i] = GF_EXP[_i - 255]


def gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return GF_EXP[GF_LOG[a] + GF_LOG[b]]


def rs_generator_poly(ec_len: int) -> list[int]:
    poly = [1]
    for i in range(ec_len):
        nxt = [0] * (len(poly) + 1)
        factor = GF_EXP[i]
        for j, coef in enumerate(poly):
            nxt[j] ^= coef
            nxt[j + 1] ^= gf_mul(coef, factor)
        poly = nxt
    return poly


def rs_compute_ec(data: list[int], ec_len: int) -> list[int]:
    gen = rs_generator_poly(ec_len)
    res = list(data) + [0] * ec_len
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= gf_mul(gen[j], coef)
    return res[len(data):]


# Version specs: (version, ecc_level, ecc_bits, blocks, data_per_block, ec_per_block, align_coords)
QR_SPECS = [
    # ECC Level M (15% recovery) - Versions 1..6
    (1, "M", 0b00, 1, 16, 10, []),
    (2, "M", 0b00, 1, 28, 16, [6, 18]),
    (3, "M", 0b00, 1, 44, 26, [6, 22]),
    (4, "M", 0b00, 2, 32, 18, [6, 26]),
    (5, "M", 0b00, 2, 43, 24, [6, 30]),
    (6, "M", 0b00, 4, 27, 16, [6, 34]),
    # ECC Level L fallback for longer URLs (up to 134 bytes)
    (6, "L", 0b01, 2, 68, 18, [6, 34]),
]


def choose_spec(byte_len: int):
    for spec in QR_SPECS:
        _, _, _, blocks, dpb, _, _ = spec
        total_data_bits = blocks * dpb * 8
        # Mode (4) + Byte count (8) = 12 bits overhead for Versions 1..6
        if 12 + byte_len * 8 <= total_data_bits:
            return spec
    raise ValueError(f"URL terlalu panjang ({byte_len} bytes). Gunakan URL <= 134 karakter.")


def encode_data_codewords(payload: bytes, total_data_bytes: int) -> list[int]:
    bits: list[int] = []

    def push_bits(val: int, count: int) -> None:
        for shift in range(count - 1, -1, -1):
            bits.append((val >> shift) & 1)

    push_bits(0b0100, 4)  # Byte mode
    push_bits(len(payload), 8)
    for b in payload:
        push_bits(b, 8)

    max_bits = total_data_bytes * 8
    terminator = min(4, max_bits - len(bits))
    push_bits(0, terminator)

    while len(bits) % 8 != 0:
        bits.append(0)

    codewords = []
    for i in range(0, len(bits), 8):
        byte_val = 0
        for b in bits[i:i + 8]:
            byte_val = (byte_val << 1) | b
        codewords.append(byte_val)

    pad_bytes = [0xEC, 0x11]
    idx = 0
    while len(codewords) < total_data_bytes:
        codewords.append(pad_bytes[idx % 2])
        idx += 1

    return codewords


def build_final_bitstream(payload: bytes):
    version, ecc_name, ecc_bits, blocks, dpb, epb, align_coords = choose_spec(len(payload))
    total_data = blocks * dpb
    data_cw = encode_data_codewords(payload, total_data)

    data_blocks = [data_cw[i * dpb:(i + 1) * dpb] for i in range(blocks)]
    ec_blocks = [rs_compute_ec(blk, epb) for blk in data_blocks]

    interleaved: list[int] = []
    for i in range(dpb):
        for blk in data_blocks:
            interleaved.append(blk[i])
    for i in range(epb):
        for ec in ec_blocks:
            interleaved.append(ec[i])

    all_bits: list[int] = []
    for cw in interleaved:
        for shift in range(7, -1, -1):
            all_bits.append((cw >> shift) & 1)

    # Remainder bits (V2..V6 have 7 remainder bits; V1 has 0)
    remainder = 7 if 2 <= version <= 6 else 0
    all_bits.extend([0] * remainder)

    return version, ecc_bits, align_coords, all_bits


def format_info_bits(ecc_bits: int, mask_id: int) -> list[int]:
    data = (ecc_bits << 3) | mask_id
    rem = data << 10
    gen = 0x537
    for shift in range(14, 9, -1):
        if (rem >> shift) & 1:
            rem ^= gen << (shift - 10)
    combined = ((data << 10) | rem) ^ 0x5412
    return [(combined >> s) & 1 for s in range(14, -1, -1)]


def build_base_matrix(version: int, align_coords: list[int]):
    size = version * 4 + 17
    matrix = [[None] * size for _ in range(size)]
    is_func = [[False] * size for _ in range(size)]

    def set_func(r: int, c: int, val: int) -> None:
        if 0 <= r < size and 0 <= c < size:
            matrix[r][c] = val
            is_func[r][c] = True

    def add_finder(top: int, left: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = top + dr, left + dc
                if not (0 <= r < size and 0 <= c < size):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_func(r, c, 0)
                elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                    set_func(r, c, 1)
                else:
                    set_func(r, c, 0)

    add_finder(0, 0)
    add_finder(0, size - 7)
    add_finder(size - 7, 0)

    # Timing patterns
    for i in range(8, size - 8):
        bit = 1 if i % 2 == 0 else 0
        set_func(6, i, bit)
        set_func(i, 6, bit)

    # Alignment patterns
    for r0 in align_coords:
        for c0 in align_coords:
            if (r0 <= 8 and c0 <= 8) or (r0 <= 8 and c0 >= size - 8) or (r0 >= size - 8 and c0 <= 8):
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
                    set_func(r0 + dr, c0 + dc, val)

    # Dark module
    set_func(4 * version + 9, 8, 1)

    # Reserve format info strips
    for i in range(9):
        if i != 6:
            is_func[8][i] = True
            is_func[i][8] = True
    for i in range(size - 8, size):
        is_func[8][i] = True
    for i in range(size - 7, size):
        is_func[i][8] = True

    return matrix, is_func


def mask_condition(mask_id: int, r: int, c: int) -> bool:
    if mask_id == 0:
        return (r + c) % 2 == 0
    if mask_id == 1:
        return r % 2 == 0
    if mask_id == 2:
        return c % 3 == 0
    if mask_id == 3:
        return (r + c) % 3 == 0
    if mask_id == 4:
        return ((r // 2) + (c // 3)) % 2 == 0
    if mask_id == 5:
        return ((r * c) % 2) + ((r * c) % 3) == 0
    if mask_id == 6:
        return (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
    return (((r + c) % 2) + ((r * c) % 3)) % 2 == 0


def apply_format_bits(matrix: list[list[int]], ecc_bits: int, mask_id: int) -> None:
    size = len(matrix)
    fb = format_info_bits(ecc_bits, mask_id)
    # Top-left horizontal & vertical
    coords1 = [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
               (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8)]
    for idx, (r, c) in enumerate(coords1):
        matrix[r][c] = fb[idx]
    # Bottom-left vertical & top-right horizontal
    for i in range(7):
        matrix[size - 1 - i][8] = fb[i]
    for i in range(8):
        matrix[8][size - 8 + i] = fb[7 + i]


def penalty_score(matrix: list[list[int]]) -> int:
    size = len(matrix)
    score = 0

    # Rule 1: 5+ consecutive same color in row/col
    for r in range(size):
        run_color = matrix[r][0]
        run_len = 1
        for c in range(1, size):
            if matrix[r][c] == run_color:
                run_len += 1
            else:
                if run_len >= 5:
                    score += 3 + (run_len - 5)
                run_color = matrix[r][c]
                run_len = 1
        if run_len >= 5:
            score += 3 + (run_len - 5)

    for c in range(size):
        run_color = matrix[0][c]
        run_len = 1
        for r in range(1, size):
            if matrix[r][c] == run_color:
                run_len += 1
            else:
                if run_len >= 5:
                    score += 3 + (run_len - 5)
                run_color = matrix[r][c]
                run_len = 1
        if run_len >= 5:
            score += 3 + (run_len - 5)

    # Rule 2: 2x2 blocks
    for r in range(size - 1):
        for c in range(size - 1):
            v = matrix[r][c]
            if v == matrix[r][c + 1] == matrix[r + 1][c] == matrix[r + 1][c + 1]:
                score += 3

    # Rule 3: finder-like pattern 1011101 + 0000
    pat_a = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]
    pat_b = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]
    for r in range(size):
        row = matrix[r]
        for c in range(size - 10):
            seg = row[c:c + 11]
            if seg == pat_a or seg == pat_b:
                score += 40
    for c in range(size):
        col = [matrix[r][c] for r in range(size)]
        for r in range(size - 10):
            seg = col[r:r + 11]
            if seg == pat_a or seg == pat_b:
                score += 40

    # Rule 4: dark ratio
    dark = sum(sum(row) for row in matrix)
    total = size * size
    pct = (dark * 100) / total
    score += int(abs(pct - 50) // 5) * 10
    return score


def make_qr_matrix(text: str) -> list[list[int]]:
    payload = text.encode("utf-8")
    version, ecc_bits, align_coords, bits = build_final_bitstream(payload)
    base, is_func = build_base_matrix(version, align_coords)
    size = len(base)

    # Place data bits into a template
    placed = [row[:] for row in base]
    bit_idx = 0
    col = size - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        row_range = range(size - 1, -1, -1) if upward else range(size)
        for r in row_range:
            for dc in (0, -1):
                c = col + dc
                if not is_func[r][c]:
                    placed[r][c] = bits[bit_idx] if bit_idx < len(bits) else 0
                    bit_idx += 1
        col -= 2
        upward = not upward

    best_matrix = None
    best_score = 10**9
    for mask_id in range(8):
        cand = [row[:] for row in placed]
        for r in range(size):
            for c in range(size):
                if not is_func[r][c] and mask_condition(mask_id, r, c):
                    cand[r][c] ^= 1
        apply_format_bits(cand, ecc_bits, mask_id)
        sc = penalty_score(cand)
        if sc < best_score:
            best_score = sc
            best_matrix = cand

    return best_matrix


def render_birthday_qr_card(url: str, output_path: Path) -> Path:
    matrix = make_qr_matrix(url)
    n = len(matrix)

    # High-contrast burgundy on warm cream for effortless phone scanning
    bg_cream = (250, 243, 237)
    card_white = (255, 253, 251)
    burgundy = (140, 18, 25)
    soft_text = (111, 78, 80)
    border_pink = (232, 200, 194)

    module_px = 14
    quiet_modules = 4
    qr_size = (n + quiet_modules * 2) * module_px

    card_w = max(720, qr_size + 180)
    card_h = qr_size + 310

    img = Image.new("RGB", (card_w, card_h), bg_cream)
    draw = ImageDraw.Draw(img)

    # Outer card
    margin = 28
    draw.rounded_rectangle(
        [margin, margin, card_w - margin, card_h - margin],
        radius=36,
        fill=card_white,
        outline=border_pink,
        width=4,
    )

    # Inner dotted-feel accent border
    draw.rounded_rectangle(
        [margin + 14, margin + 14, card_w - margin - 14, card_h - margin - 14],
        radius=26,
        outline=(240, 222, 214),
        width=2,
    )

    # Load system fonts with safe fallback
    def load_font(size: int, bold: bool = False):
        candidates = (
            ["C:/Windows/Fonts/georgiab.ttf", "C:/Windows/Fonts/arialbd.ttf"]
            if bold
            else ["C:/Windows/Fonts/georgia.ttf", "C:/Windows/Fonts/arial.ttf"]
        )
        for path in candidates:
            if Path(path).exists():
                return ImageFont.truetype(path, size)
        return ImageFont.load_default()

    font_title = load_font(34, bold=True)
    font_sub = load_font(20, bold=False)
    font_url = load_font(16, bold=False)

    # Title & Subtitle
    title_text = "Scan Me, Pikoo Ndutt!"
    sub_text = "Happy 20th Birthday • 08-12-2006"

    tb = draw.textbbox((0, 0), title_text, font=font_title)
    draw.text(((card_w - (tb[2] - tb[0])) // 2, 64), title_text, fill=burgundy, font=font_title)

    sb = draw.textbbox((0, 0), sub_text, font=font_sub)
    draw.text(((card_w - (sb[2] - sb[0])) // 2, 114), sub_text, fill=soft_text, font=font_sub)

    # QR container box (pure white quiet zone for reliable scanning)
    qr_x = (card_w - qr_size) // 2
    qr_y = 158
    draw.rounded_rectangle(
        [qr_x - 10, qr_y - 10, qr_x + qr_size + 10, qr_y + qr_size + 10],
        radius=20,
        fill=(255, 255, 255),
        outline=(236, 214, 210),
        width=3,
    )

    # Draw QR modules
    offset_x = qr_x + quiet_modules * module_px
    offset_y = qr_y + quiet_modules * module_px
    for r in range(n):
        for c in range(n):
            if matrix[r][c] == 1:
                x0 = offset_x + c * module_px
                y0 = offset_y + r * module_px
                draw.rectangle([x0, y0, x0 + module_px - 1, y0 + module_px - 1], fill=burgundy)

    # Bottom caption & URL
    footer_msg = "A special birthday surprise made with love"
    fb = draw.textbbox((0, 0), footer_msg, font=font_sub)
    draw.text(((card_w - (fb[2] - fb[0])) // 2, qr_y + qr_size + 28), footer_msg, fill=burgundy, font=font_sub)

    ub = draw.textbbox((0, 0), url, font=font_url)
    draw.text(((card_w - (ub[2] - ub[0])) // 2, qr_y + qr_size + 62), url, fill=soft_text, font=font_url)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(output_path, format="PNG")
    return output_path


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python generate_qr.py <URL> [output.png]")
        sys.exit(1)
    target_url = sys.argv[1].strip()
    out_file = Path(sys.argv[2]) if len(sys.argv) >= 3 else Path("pikoo-birthday-qr.png")
    saved = render_birthday_qr_card(target_url, out_file)
    print(f"QR Code saved to: {saved.resolve()}")
