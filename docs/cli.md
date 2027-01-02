# CLI

::: v-pre

## CLI

```sh
npx qrbar --help          # or install globally: bun add -g qrbar  ->  qrbar
```

```sh
qrbar qr "https://xerobi.com"                      # SVG on stdout (terminal output on a TTY)
qrbar qr "hello" -f terminal                       # draw in the terminal
qrbar qr "hello" -o hello.png --size 12            # format inferred from the extension
echo "from a pipe" | qrbar qr - -o pipe.svg

qrbar wifi --ssid Home --password hunter22 -o wifi.png
qrbar url xerobi.com
qrbar email a@b.co --subject "Hello" --body "Hi there"
qrbar geo 23.8103 90.4125 --query Dhaka
qrbar vcard --first-name Anis --last-name Rahman --phone +8801700000000 --email a@xerobi.com
qrbar event --title Launch --start 2026-12-31T18:00 --end 2026-12-31T19:00
qrbar otp --secret JBSWY3DPEHPK3PXP --account me@x.co --issuer Xerobi

qrbar barcode ean13 590123412345 -o ean.svg
qrbar barcode code128 "Hello-123" -f terminal
qrbar types                                        # list QR types and barcode types

qrbar read ticket.png                              # print what a QR code or barcode says
qrbar read ticket.png --json                       # type, text, version, corners, ...
cat ticket.png | qrbar read -                      # from stdin
```

| Flag                                                       | Meaning                                                                                               |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `-f, --format`                                             | `svg`, `png`, `terminal`, `unicode`, `ansi`, `compact`. Default: `terminal` on a TTY, otherwise `svg` |
| `-o, --output`                                             | Write to a file; format inferred from `.svg`, `.png`, `.txt`                                          |
| `--size`, `--border`, `--fg`, `--bg`, `--invert`           | Appearance (`--fg`/`--bg` must be hex colours for PNG)                                                |
| `--height`, `--no-text`                                    | Barcode bar height and the printed text                                                               |
| `--ecc`, `--boost-ecc`, `--min-version`, `--eci`, `--fnc1` | QR options                                                                                            |
| `--checksum`                                               | Add a check character (Code 39, ITF)                                                                  |

PNG data is never written to a terminal; use `-o`. `qrbar read` accepts PNG files only. Exit codes: `0` success, `1` the data cannot be encoded or no code was found, `2` usage error.


## Error handling

Encoding problems throw `RangeError` (data too long, invalid value, bad check digit) or `TypeError` (wrong input type). Messages say what to fix, so they are safe to show to users.

```ts
try {
  encodeBarcode('ean13', '5901234123450')
} catch (e) {
  // RangeError: ean13: invalid check digit (expected 7, got 0)
}
```

:::
