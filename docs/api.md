# API reference

::: v-pre

## BarcodeLabel

```ts
/** A piece of human-readable text under a barcode. */
export interface BarcodeLabel {
    /** Text to print. */
    text: string;
    /** First module (inclusive) of the span the text is centred under. May be negative. */
    start: number;
    /** Last module (exclusive) of the span. May exceed the symbol width. */
    end: number;
}
```

## BARCODE_TYPES

```ts
/** The supported barcode symbologies. */
export declare const BARCODE_TYPES: readonly ['code128', 'code39', 'code93', 'ean13', 'ean8', 'upca', 'upce', 'itf', 'itf14', 'codabar'];
```

## BarcodeType

```ts
/** Name of a barcode symbology. */
export type BarcodeType = (typeof BARCODE_TYPES)[number];
```

## BarcodeOptions

```ts
/** Options for `encodeBarcode`. */
export interface BarcodeOptions {
    /**
     * Append a check character. Applies to `code39` (modulo 43) and `itf` (modulo 10).
     * EAN, UPC, ITF-14 and Code 93 always include their check digits; Code 128 always
     * includes its own.
     */
    checksum?: boolean;
}
```

## BarcodeResult

```ts
/** An encoded barcode. */
export interface BarcodeResult {
    /** Always `barcode`. */
    readonly kind: 'barcode';
    /** Symbology used. */
    readonly type: BarcodeType;
    /** The value that was requested. */
    readonly value: string;
    /** The data actually encoded, including any generated check digit or padding. */
    readonly text: string;
    /** `modules[x]` is `true` for a bar. Excludes the quiet zone. */
    readonly modules: boolean[];
    /** Human-readable text groups and where they sit under the bars. */
    readonly labels: BarcodeLabel[];
    /** Module ranges `[start, end)` whose bars extend down through the text (EAN/UPC guards). */
    readonly guards: Array<[number, number]>;
}
```

## encodeBarcode

```ts
/**
 * Encodes `value` as a linear barcode and returns its bar/space pattern.
 *
 * @throws {RangeError} if the value cannot be represented in the chosen symbology
 *   (wrong length, unsupported characters, bad check digit).
 */
export declare function encodeBarcode(type: BarcodeType, value: string, options?: BarcodeOptions): BarcodeResult;
```

## payload.text

```ts
/** Plain text, validated to be non-empty. */
export declare function text(value: string): string;
```

## payload.url

```ts
/**
 * A web address. A missing scheme defaults to `https://`.
 * @throws {RangeError} if the result is not a valid absolute URL.
 */
export declare function url(value: string): string;
```

## EmailOptions

```ts
/** Fields of a `mailto:` payload. */
export interface EmailOptions {
    /** One or more recipients. */
    to: string | string[];
    /** Carbon copy recipients. */
    cc?: string | string[];
    /** Blind carbon copy recipients. */
    bcc?: string | string[];
    /** Subject line. */
    subject?: string;
    /** Message text. */
    body?: string;
}
```

## payload.email

```ts
/** A `mailto:` link that opens a pre-filled draft. */
export declare function email(options: EmailOptions): string;
```

## payload.phone

```ts
/** A `tel:` link. Use the international format (`+8801…`) for best results. */
export declare function phone(number: string): string;
```

## SmsOptions

```ts
/** Fields of an SMS payload. */
export interface SmsOptions {
    number: string;
    message?: string;
    /**
     * `smsto` (`SMSTO:+1555:hi`) is the form most generators and scanners use; `sms` is the
     * RFC 5724 URI (`sms:+1555?body=hi`).
     * @default 'smsto'
     */
    scheme?: 'smsto' | 'sms';
}
```

## payload.sms

```ts
/** A pre-filled text message. */
export declare function sms(options: SmsOptions): string;
```

## WhatsAppOptions

```ts
/** Fields of a WhatsApp chat link. */
export interface WhatsAppOptions {
    /** International number; digits only after normalisation. */
    number: string;
    message?: string;
}
```

## payload.whatsapp

```ts
/** A `wa.me` link that opens a WhatsApp chat. */
export declare function whatsapp(options: WhatsAppOptions): string;
```

## WifiOptions

```ts
/** Credentials of a Wi-Fi network to join by scanning. */
export interface WifiOptions {
    /** Network name. */
    ssid: string;
    password?: string;
    /**
     * `WPA` covers WPA/WPA2/WPA3-personal for virtually all phones; `SAE` marks WPA3-only.
     * Defaults to `WPA` when a password is given and `nopass` otherwise.
     */
    security?: 'WPA' | 'WEP' | 'SAE' | 'nopass';
    /** Set for networks that do not broadcast their SSID. */
    hidden?: boolean;
}
```

## payload.wifi

```ts
/** Join-a-network code understood by the iOS and Android camera apps. */
export declare function wifi(options: WifiOptions): string;
```

## ContactOptions

```ts
/** Contact card fields, shared by `vcard` and `mecard`. */
export interface ContactOptions {
    firstName?: string;
    lastName?: string;
    /** Display name. Derived from first and last name when omitted. */
    fullName?: string;
    organization?: string;
    jobTitle?: string;
    phones?: Array<string | {
        number: string;
        type?: 'cell' | 'work' | 'home' | 'fax';
    }>;
    emails?: Array<string | {
        address: string;
        type?: 'work' | 'home';
    }>;
    urls?: string[];
    address?: {
        street?: string;
        city?: string;
        region?: string;
        postalCode?: string;
        country?: string;
    };
    note?: string;
    /** `YYYY-MM-DD` */
    birthday?: string;
}
```

## payload.vcard

```ts
/** A vCard 3.0 contact: scanning it offers to add the person to the address book. */
export declare function vcard(contact: ContactOptions): string;
```

## payload.mecard

```ts
/**
 * A MeCard contact (NTT DoCoMo). Much more compact than a vCard, so the QR code is smaller
 * and easier to scan. Supports one address and drops phone/email type labels.
 */
export declare function mecard(contact: ContactOptions): string;
```

## GeoOptions

```ts
/** A geographic location. */
export interface GeoOptions {
    /** Latitude, -90 to 90. */
    latitude: number;
    /** Longitude, -180 to 180. */
    longitude: number;
    /** Metres above sea level. */
    altitude?: number;
    /** Label or search query shown by map apps (a widely supported extension). */
    query?: string;
}
```

## payload.geo

```ts
/** A `geo:` location that opens in the default maps app. */
export declare function geo(options: GeoOptions): string;
```

## EventOptions

```ts
/** A calendar event. */
export interface EventOptions {
    title: string;
    /**
     * A `Date` or ISO string. Date-only strings (`2026-12-31`) make an all-day event;
     * strings without a zone (`2026-12-31T18:00`) are floating local time; anything else
     * (a `Date`, or a string with `Z`/offset) is converted to UTC.
     */
    start: Date | string;
    /**
     * Same formats as `start`. For all-day events the end date is exclusive (per iCalendar);
     * omit it for a single day.
     */
    end?: Date | string;
    location?: string;
    description?: string;
}
```

## payload.event

```ts
/** A calendar event (iCalendar VEVENT): scanning it offers to add it to the calendar. */
export declare function event(options: EventOptions): string;
```

## CryptoOptions

```ts
/** A cryptocurrency payment request. */
export interface CryptoOptions {
    /** URI scheme, e.g. `bitcoin`, `litecoin`, `bitcoincash`, `dogecoin`. @default 'bitcoin' */
    coin?: string;
    address: string;
    /** Amount in whole coins (BIP 21). */
    amount?: number | string;
    label?: string;
    message?: string;
}
```

## payload.crypto

```ts
/** A BIP 21 payment request for Bitcoin-style coins. */
export declare function crypto(options: CryptoOptions): string;
```

## OtpOptions

```ts
/** A one-time password account for authenticator apps. */
export interface OtpOptions {
    /** @default 'totp' */
    type?: 'totp' | 'hotp';
    /** Base32 shared secret. Spaces and case are ignored. */
    secret: string;
    /** Account name, usually an email address. */
    account: string;
    issuer?: string;
    algorithm?: 'SHA1' | 'SHA256' | 'SHA512';
    digits?: 6 | 7 | 8;
    /** Seconds per code (TOTP). Authenticator apps default to 30. */
    period?: number;
    /** Initial counter (required for HOTP). */
    counter?: number;
}
```

## payload.otp

```ts
/** An `otpauth://` URI for authenticator apps (Google Authenticator key URI format). */
export declare function otp(options: OtpOptions): string;
```

## EpcOptions

```ts
/** A SEPA credit transfer (EPC QR code). */
export interface EpcOptions {
    /** Beneficiary name, up to 70 characters. */
    name: string;
    iban: string;
    bic?: string;
    /** Amount in euros, 0.01 to 999999999.99. */
    amount?: number;
    /** Free-text purpose of payment, up to 140 characters. Exclusive with `reference`. */
    remittance?: string;
    /** Structured creditor reference (e.g. ISO 11649), up to 35 characters. */
    reference?: string;
    /** Beneficiary-to-originator information, up to 70 characters. */
    info?: string;
}
```

## payload.epc

```ts
/** A SEPA credit transfer (EPC "GiroCode") understood by most European banking apps. */
export declare function epc(options: EpcOptions): string;
```

## payload

```ts
/** All QR type builders, grouped for convenient access: `payload.wifi({ … })`. */
export declare const payload: {
    readonly text: typeof text;
    readonly url: typeof url;
    readonly email: typeof email;
    readonly phone: typeof phone;
    readonly sms: typeof sms;
    readonly whatsapp: typeof whatsapp;
    readonly wifi: typeof wifi;
    readonly vcard: typeof vcard;
    readonly mecard: typeof mecard;
    readonly geo: typeof geo;
    readonly event: typeof event;
    readonly crypto: typeof crypto;
    readonly otp: typeof otp;
    readonly epc: typeof epc;
};
```

## QrInput

```ts
/** Text, or raw bytes (`Uint8Array` or an array of 0-255 integers). */
export type QrInput = string | ArrayLike<number>;
```

## QrOptions

```ts
/** Options for QR encoding. */
export interface QrOptions {
    /**
     * Error correction level. Higher levels survive more damage but need a denser symbol.
     *
     * - `L` recovers up to ~7% of the symbol
     * - `M` recovers up to ~15%
     * - `Q` recovers up to ~25%
     * - `H` recovers up to ~30%
     *
     * @default 'M'
     */
    ecc?: QrEcc;
    /**
     * Raise the error correction level as far as possible without increasing the symbol size.
     * @default false
     */
    boostEcc?: boolean;
    /** Smallest version (size) to consider, 1-40. @default 1 */
    minVersion?: number;
    /** Largest version (size) to consider, 1-40. @default 40 */
    maxVersion?: number;
    /** Force a mask pattern 0-7, or -1 to pick the best one automatically. @default -1 */
    maskPattern?: number;
    /**
     * Prefix the data with an ECI header declaring UTF-8. Some scanners need this to decode
     * non-ASCII text correctly; many older ones mishandle it, so it is off by default.
     * @default false
     */
    eci?: boolean;
    /**
     * Mark the symbol as GS1 (FNC1 in first position). Pass the raw element string, with ASCII 29
     * (`\x1D`) after each variable-length field that is not last. The data is not validated.
     * @default false
     */
    fnc1?: boolean;
}
```

## QrResult

```ts
/** An encoded QR symbol. */
export interface QrResult {
    readonly kind: 'qr';
    /** Symbol version, 1-40. */
    readonly version: number;
    /** Width and height in modules (`version * 4 + 17`). Excludes any quiet zone. */
    readonly size: number;
    /** Error correction level actually used (may exceed the requested one with `boostEcc`). */
    readonly ecc: QrEcc;
    /** Mask pattern used, 0-7. */
    readonly maskPattern: number;
    /** `data[y][x]` is `true` for a dark module. */
    readonly data: boolean[][];
    /** `types[y][x]` tells what the module is for; see {@link ModuleType}. */
    readonly types: ModuleType[][];
}
```

## encodeQR

```ts
/**
 * Encodes text or bytes as a QR Code and returns its module grid (without a quiet zone).
 *
 * @throws {RangeError} if the data does not fit or an option is out of range.
 */
export declare function encodeQR(data: QrInput, options?: QrOptions): QrResult;
```

## ModuleType

```ts
/** What each module of a symbol is for. Useful for custom styling (e.g. rounded finders). */
export declare const ModuleType: {
    /** Encoded data or error correction. */
    readonly Data: 0;
    /** Format/version information and the dark module. */
    readonly Function: 1;
    /** Finder pattern (including its separator). */
    readonly Position: 2;
    /** Timing pattern. */
    readonly Timing: 3;
    /** Alignment pattern. */
    readonly Alignment: 4;
};
```

## ModuleType

```ts
export type ModuleType = (typeof ModuleType)[keyof typeof ModuleType];
```

## QrEcc

```ts
/** QR error correction level, from lowest (`L`) to highest (`H`). */
export type QrEcc = 'L' | 'M' | 'Q' | 'H';
```

## BarcodeScan

```ts
/** A barcode read from an image. */
export interface BarcodeScan {
    /** Always `barcode`. */
    readonly kind: 'barcode';
    /** Symbology detected. */
    readonly type: BarcodeType;
    /** Decoded data. Start/stop characters and check characters are not included, except for
     *  EAN, UPC and ITF-14, whose check digit is part of the number. */
    readonly text: string;
    /** AIM symbology identifier, e.g. `]C1` for GS1-128 or `]E0` for EAN-13. */
    readonly symbology: string;
}
```

## ReadBarcodeOptions

```ts
/** Options for `decodeBarcode`. */
export interface ReadBarcodeOptions {
    /**
     * Retry on enlarged copies of the image when nothing is found, which helps with bars only a
     * pixel or two wide. Turn it off for video frames.
     * @default true
     */
    upscale?: boolean;
    /** Restrict reading to these symbologies. Default: all. */
    types?: readonly BarcodeType[];
    /** `'auto'` (default) also tries light bars on a dark background. */
    invert?: 'auto' | 'never' | 'only';
}
```

## decodeBarcode

```ts
/**
 * Reads a linear barcode from an image. Barcodes must be roughly axis-aligned (upright,
 * upside down, or turned 90 degrees); small tilts are tolerated.
 *
 * @returns the decoded barcode, or `null` if none could be read.
 */
export declare function decodeBarcode(image: ImageLike, options?: ReadBarcodeOptions): BarcodeScan | null;
```

## ImageLike

```ts
/**
 * Pixels to scan. Compatible with the browser's `ImageData` (RGBA, 4 bytes per pixel).
 * Also accepts 3 bytes per pixel (RGB) or 1 byte per pixel (grayscale).
 */
export interface ImageLike {
    readonly data: ArrayLike<number>;
    readonly width: number;
    readonly height: number;
}
```

## Point

```ts
/** A position in image pixels. */
export interface Point {
    /** Horizontal position. */
    x: number;
    /** Vertical position. */
    y: number;
}
```

## ReadOptions

```ts
/** Options for `decode`: the QR and barcode options combined. */
export type ReadOptions = ReadQrOptions & ReadBarcodeOptions;
```

## decode

```ts
/**
 * Reads whatever code is in the image: a QR code first, then a linear barcode.
 *
 * @returns the decoded symbol, or `null` if nothing could be read.
 */
export declare function decode(image: ImageLike, options?: ReadOptions): QrScan | BarcodeScan | null;
```

## decodePNG

```ts
/**
 * Decodes a PNG into RGBA pixels. Supports every colour type and bit depth, palettes,
 * transparency and Adam7 interlacing. Transparent pixels are kept (alpha is preserved).
 *
 * @throws {Error} if the data is not a valid PNG.
 */
export declare function decodePNG(bytes: Uint8Array): Promise<ImageLike & {
    data: Uint8ClampedArray;
}>;
```

## QrScan

```ts
/** A QR code read from an image. */
export interface QrScan {
    /** Always `qr`. */
    readonly kind: 'qr';
    /** Decoded text. Bytes that are not valid UTF-8 are read as ISO-8859-1, as the standard says. */
    readonly text: string;
    /**
     * AIM symbology identifier: `]Q1` plain, `]Q3` GS1 (FNC1 first position), `]Q5` FNC1 second
     * position; `]Q2`, `]Q4`, `]Q6` are the same with an ECI header.
     */
    readonly symbology: string;
    /** The raw payload bytes. */
    readonly bytes: Uint8Array;
    /** Symbol version, 1-40. */
    readonly version: number;
    /** Error correction level of the symbol. */
    readonly ecc: QrEcc;
    /** Mask pattern, 0-7. */
    readonly maskPattern: number;
    /** Symbol corners in image pixels: top-left, top-right, bottom-right, bottom-left. */
    readonly corners: [Point, Point, Point, Point];
    /** Codewords repaired by error correction (0 for a clean symbol). */
    readonly correctedErrors: number;
}
```

## ReadQrOptions

```ts
/** Options for `decodeQR`. */
export interface ReadQrOptions {
    /**
     * Retry on enlarged copies of the image when nothing is found, which helps with symbols only
     * a pixel or two per module. Costs time on images without a code; turn it off for video frames.
     * @default true
     */
    upscale?: boolean;
    /**
     * `'auto'` (default) also tries light-on-dark codes when the normal pass finds nothing,
     * `'never'` skips that, `'only'` tries only light-on-dark.
     */
    invert?: 'auto' | 'never' | 'only';
}
```

## decodeQR

```ts
/**
 * Finds and decodes a QR Code in an image. Handles rotation, perspective, uneven lighting and
 * damage within the code's error-correction capacity.
 *
 * @returns the decoded symbol, or `null` if none could be read.
 */
export declare function decodeQR(image: ImageLike, options?: ReadQrOptions): QrScan | null;
```

## Code

```ts
/** A symbol ready to render: an encoded QR code or barcode. */
export type Code = QrResult | BarcodeResult;
```

## RenderInput

```ts
/** Anything the renderers accept: an encoded symbol, or text/bytes to encode as a QR code. */
export type RenderInput = Code | QrInput;
```

## RenderOptions

```ts
/** Options shared by all renderers. */
export interface RenderOptions extends QrOptions {
    /**
     * Quiet zone around the symbol, in modules. Scanners need it to find the symbol.
     * Defaults to 4 for QR codes (the standard) and 10 for barcodes.
     */
    border?: number;
    /** Swap dark and light. */
    invert?: boolean;
}
```

## PngLogo

```ts
/** Logo placed on a PNG QR code. */
export interface PngLogo extends LogoPlacement {
    /** Logo pixels (RGBA, RGB or gray), for example from `decodePNG` or a canvas `ImageData`. */
    image: ImageLike;
}
```

## PngOptions

```ts
/** Options for `renderPNG`. */
export interface PngOptions extends RenderOptions, StyleOptions {
    /** Logo in the middle of a QR code. Text input then defaults to ECC `H`. */
    logo?: PngLogo;
    /** Pixels per module (QR) or per narrow bar (barcode). @default 8 for QR, 2 for barcodes */
    moduleSize?: number;
    /** Colour of dark modules as `#rgb`, `#rrggbb` or with alpha. @default '#000000' */
    foreground?: string;
    /** Colour of light modules as hex, or `'transparent'`. @default '#ffffff' */
    background?: string;
    /** Barcode bar height in pixels. Barcode PNGs contain bars only, no text. @default 80 */
    height?: number;
}
```

## renderPNG

```ts
/**
 * Renders a QR code or barcode as PNG bytes. Needs no canvas or native code.
 * Barcode PNGs contain the bars only; use {@link renderSVG} for human-readable text.
 */
export declare function renderPNG(input: RenderInput, options?: PngOptions): Uint8Array;
```

## renderPNGDataURL

```ts
/** Renders a PNG and returns it as a `data:image/png;base64,…` URL for `<img src>`. */
export declare function renderPNGDataURL(input: RenderInput, options?: PngOptions): string;
```

## svgToDataURL

```ts
/** Returns an SVG string as a `data:image/svg+xml` URL for `<img src>`. */
export declare function svgToDataURL(svg: string): string;
```

## DOT_STYLES

```ts
/** The available module shapes. */
export declare const DOT_STYLES: readonly ['square', 'dots', 'rounded', 'classy', 'classy-rounded', 'extra-rounded'];
```

## DotStyle

```ts
/** Shape of data modules and of the finder ("corner") patterns. */
export type DotStyle = (typeof DOT_STYLES)[number];
```

## StyleOptions

```ts
/** Visual styling of QR codes. */
export interface StyleOptions {
    /** Shape of the data modules (QR only). @default 'square' */
    dotStyle?: DotStyle;
    /** Shape of the outer ring of the three corner patterns (QR only). @default 'square' */
    cornerStyle?: DotStyle;
    /** Shape of the centre of the three corner patterns (QR only). @default 'square' */
    cornerDotStyle?: DotStyle;
    /** Colour of the corner rings. @default the foreground colour */
    cornerColor?: string;
    /** Colour of the corner centres. @default `cornerColor`, then the foreground colour */
    cornerDotColor?: string;
}
```

## LogoPlacement

```ts
/** Size and appearance of the area around a logo. */
export interface LogoPlacement {
    /** Logo width and height as a fraction of the symbol width (without quiet zone). @default 0.2 */
    size?: number;
    /** Clear space around the logo, in modules. @default 0.5 */
    padding?: number;
    /**
     * Corner rounding of the logo and its plate, as a fraction of their side: `0` is sharp and
     * `0.5` is a circle. @default 0.2
     */
    radius?: number;
    /** Colour of a plate behind the logo. @default none (the QR background shows) */
    background?: string;
}
```

## SvgLogo

```ts
/** Logo placed on an SVG QR code. */
export interface SvgLogo extends LogoPlacement {
    /**
     * Image URL or `data:` URL placed in the middle of a QR code. Use a `data:` URL if the SVG
     * will be shown through `<img>`, which does not load external files.
     */
    src: string;
}
```

## SvgOptions

```ts
/** Options for `renderSVG`. */
export interface SvgOptions extends RenderOptions, StyleOptions {
    /** Logo in the middle of a QR code. Text input then defaults to ECC `H`. */
    logo?: SvgLogo;
    /** Pixels per module (QR) or per narrow bar (barcode). @default 10 for QR, 2 for barcodes */
    moduleSize?: number;
    /** Colour of dark modules. @default 'black' */
    foreground?: string;
    /** Colour of light modules and the quiet zone. `null` or `'transparent'` for none. @default 'white' */
    background?: string | null;
    /** Omit `width`/`height` so the SVG scales to its container. @default false */
    responsive?: boolean;
    /** Barcode bar height in pixels. @default 80 */
    height?: number;
    /** Print the human-readable value under a barcode. @default true */
    text?: boolean;
    /** Barcode text size in pixels. @default 14 */
    fontSize?: number;
    /** Barcode text font. @default 'monospace' */
    fontFamily?: string;
    /** Vertical padding around a barcode in pixels. @default 4 */
    margin?: number;
}
```

## renderSVG

```ts
/**
 * Renders a QR code or barcode as an SVG string. Pass an encoded symbol, or text/bytes to
 * encode as a QR code (QR options such as `ecc` are then honoured).
 */
export declare function renderSVG(input: RenderInput, options?: SvgOptions): string;
```

## TextOptions

```ts
/** Options shared by the text renderers. */
export interface TextOptions extends RenderOptions {
    /** Lines of bars for a barcode. @default 4 */
    height?: number;
    /** Print the human-readable value under a barcode. @default true */
    text?: boolean;
}
```

## UnicodeOptions

```ts
/** Options for `renderUnicode`. */
export interface UnicodeOptions extends TextOptions {
    /** Glyph(s) for a dark module. @default '  ' (QR) / ' ' (barcode) */
    darkChar?: string;
    /** Glyph(s) for a light module. @default '██' (QR) / '█' (barcode) */
    lightChar?: string;
}
```

## CompactOptions

```ts
/** Options for `renderUnicodeCompact`. */
export interface CompactOptions extends TextOptions {
    /**
     * Emit ANSI colours (black on white) so the code looks right on any terminal theme.
     * Without it, light modules are drawn with ink, which suits dark terminals.
     * @default false
     */
    ansi?: boolean;
}
```

## renderUnicode

```ts
/**
 * Renders a symbol as full-block text. Light modules are drawn with ink (`█`), which looks
 * right on dark terminals; pass `invert` for light ones.
 */
export declare function renderUnicode(input: RenderInput, options?: UnicodeOptions): string;
```

## renderANSI

```ts
/**
 * Renders a symbol with ANSI background colours (black on white), so it is readable on any
 * terminal theme.
 */
export declare function renderANSI(input: RenderInput, options?: TextOptions): string;
```

## renderUnicodeCompact

```ts
/**
 * Renders a symbol at half height by packing two rows into each line with `▀`, `▄` and `█`.
 * This is the most compact text rendering and keeps QR modules square.
 */
export declare function renderUnicodeCompact(input: RenderInput, options?: CompactOptions): string;
```

:::
