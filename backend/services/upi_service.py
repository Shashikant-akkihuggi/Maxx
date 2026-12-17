"""Direct UPI payment URI and QR SVG generator for MAX Premium."""

from __future__ import annotations

import io
from typing import Any
from urllib.parse import quote

import qrcode
import qrcode.image.svg

from services.payment_config import DirectUpiConfig


def format_rupees_from_paise(amount_paise: int) -> str:
    """Format an integer paise amount as a two-decimal rupee string (e.g. 10000 -> '100.00')."""
    if not isinstance(amount_paise, int) or isinstance(amount_paise, bool) or amount_paise <= 0:
        raise ValueError("amount_paise must be a positive integer")
    return f"{amount_paise / 100:.2f}"


def build_upi_payment_uri(
    *,
    payee_vpa: str,
    payee_name: str,
    amount_paise: int,
    currency: str,
    order_id: str,
) -> str:
    """Build a standard, URL-encoded UPI intent URI bound to the fixed Premium amount and order."""
    amount_str = format_rupees_from_paise(amount_paise)
    params = (
        ("pa", quote(payee_vpa.strip(), safe="@")),
        ("pn", quote(payee_name.strip(), safe="")),
        ("am", quote(amount_str, safe=".")),
        ("cu", quote(currency.strip().upper(), safe="")),
        ("tn", quote(order_id.strip(), safe="")),
    )
    query = "&".join(f"{key}={value}" for key, value in params)
    return f"upi://pay?{query}"


def generate_upi_qr_svg(upi_uri: str) -> str:
    """Generate a deterministic, crisp black-on-white SVG QR code for a UPI payment URI."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=4,
    )
    qr.add_data(upi_uri)
    qr.make(fit=True)

    image = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    image.save(buf)
    svg_text = buf.getvalue().decode("utf-8")
    # Ensure explicit white background fill compatibility for dark UI cards when rendered as <img>
    if "style=" not in svg_text and "<svg " in svg_text:
        svg_text = svg_text.replace("<svg ", '<svg style="background:#ffffff" ', 1)
    return svg_text


def build_direct_upi_instructions(
    *,
    config: DirectUpiConfig,
    amount_paise: int,
    currency: str,
    order_id: str,
) -> dict[str, Any]:
    """Assemble safe Direct UPI payment instructions + QR SVG for an open order."""
    amount_str = format_rupees_from_paise(amount_paise)
    upi_uri = build_upi_payment_uri(
        payee_vpa=config.payee_vpa,
        payee_name=config.payee_name,
        amount_paise=amount_paise,
        currency=currency,
        order_id=order_id,
    )
    qr_svg = generate_upi_qr_svg(upi_uri)
    return {
        "payeeVpa": config.payee_vpa,
        "payeeName": config.payee_name,
        "upiUri": upi_uri,
        "qrSvg": qr_svg,
        "amount": amount_str,
        "currency": currency,
    }

