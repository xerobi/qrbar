---
title: qrbar
---
{% raw %}
# qrbar

QR codes and barcodes for any JavaScript runtime: **generate and read them, with zero dependencies.** SVG, PNG, Unicode and ANSI output, ready-made payloads for Wi-Fi, vCard, calendar events and more, a reader with error correction, and a command-line tool.

```sh
npx qrbar wifi --ssid "Home" --password "hunter22" -o wifi.png
npx qrbar read wifi.png
```

- **QR Code** (Model 2): versions 1-40, all four error-correction levels, numeric/alphanumeric/byte modes with automatic mode switching, optional UTF-8 ECI.
- **QR types**: URL, Wi-Fi, email, phone, SMS, WhatsApp, geo location, vCard, MeCard, calendar event, crypto payment, authenticator (OTP), SEPA payment (EPC).
- **Barcodes**: Code 128, Code 39, Code 93, EAN-13, EAN-8, UPC-A, UPC-E, Interleaved 2 of 5, ITF-14, Codabar.
- **Output**: SVG, PNG (no canvas, no native code), Unicode/ANSI for terminals, `data:` URLs.
- **Reading**: decode QR codes (any rotation, perspective, damage within the error-correction limit) and all of the barcodes above, from raw pixels or a PNG file.
- **Universal**: the library uses no Node or Bun APIs, so it runs in browsers, Cloudflare Workers, Deno, Bun and Node.
- **Typed**: written in TypeScript, ships declarations.



- [Install](getting-started.md)
- [QR codes](qr-codes.md)
- [Barcodes](barcodes.md)
- [Rendering](rendering.md)
- [Reading codes](reading.md)
- [CLI](cli.md)
- [API reference](api.md)
{% endraw %}
