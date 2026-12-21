import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";

export interface RelayCredentials {
  /**
   * PEM certificate.
   */
  cert: string;
  /**
   * PEM private key (PKCS #8).
   */
  key: string;
  /**
   * SHA-256 of the certificate in DER form, as lower-case hex without
   * separators: the form NVDA stores in `[remote] [[trustedCertificates]]`.
   */
  fingerprint: string;
}

const COMMON_NAME = "Guidepup NVDA relay";
const VALIDITY_BEFORE_MS = 60 * 60 * 1000;
const VALIDITY_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

// Object identifiers, DER encoded.
const OID_ECDSA_WITH_SHA256 = [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02];
const OID_COMMON_NAME = [0x55, 0x04, 0x03];

const derLength = (length: number): Buffer => {
  if (length < 0x80) {
    return Buffer.from([length]);
  }

  const bytes: number[] = [];

  for (let rest = length; rest > 0; rest >>= 8) {
    bytes.unshift(rest & 0xff);
  }

  return Buffer.from([0x80 | bytes.length, ...bytes]);
};

const der = (tag: number, ...content: Buffer[]): Buffer => {
  const body = Buffer.concat(content);

  return Buffer.concat([Buffer.from([tag]), derLength(body.length), body]);
};

const sequence = (...items: Buffer[]) => der(0x30, ...items);
const set = (...items: Buffer[]) => der(0x31, ...items);
const oid = (bytes: number[]) => der(0x06, Buffer.from(bytes));
const utf8String = (value: string) => der(0x0c, Buffer.from(value, "utf8"));
const bitString = (bytes: Buffer) => der(0x03, Buffer.from([0]), bytes);

// Callers pass positive values whose first byte has the top bit clear, so no
// leading zero byte is needed.
const integer = (bytes: Buffer): Buffer => der(0x02, bytes);

const time = (date: Date): Buffer => {
  const pad = (value: number) => String(value).padStart(2, "0");

  const year = date.getUTCFullYear();
  const month = pad(date.getUTCMonth() + 1);
  const day = pad(date.getUTCDate());
  const hours = pad(date.getUTCHours());
  const minutes = pad(date.getUTCMinutes());
  const seconds = pad(date.getUTCSeconds());

  if (year <= 2049) {
    return der(
      0x17,
      Buffer.from(
        `${pad(year % 100)}${month}${day}${hours}${minutes}${seconds}Z`,
        "ascii",
      ),
    );
  }

  return der(
    0x18,
    Buffer.from(`${year}${month}${day}${hours}${minutes}${seconds}Z`, "ascii"),
  );
};

const toPem = (label: string, body: Buffer): string => {
  const base64 = body.toString("base64");
  const lines = base64.match(/.{1,64}/g)!;

  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
};

/**
 * Make a self-signed certificate for the relay, new for each session, and
 * kept in memory only.
 *
 * NVDA trusts the relay by the fingerprint that Guidepup writes into the
 * session config, so the certificate needs no CA, host name or extensions.
 *
 * Node cannot write an X.509 certificate, so this builds the minimal DER for
 * an ECDSA P-256 certificate (RFC 5280) and signs it with `node:crypto`.
 *
 * @param {Date} [now] The current time. Defaults to now.
 * @returns {object} The certificate, its private key and its fingerprint.
 */
export function generateRelayCredentials(now = new Date()): RelayCredentials {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });

  const serialNumber = randomBytes(16);

  // Ensure a positive, non-zero INTEGER without requiring a leading zero byte.
  serialNumber[0] = (serialNumber[0] & 0x7f) | 0x01;

  const signatureAlgorithm = sequence(oid(OID_ECDSA_WITH_SHA256));
  const name = sequence(
    set(sequence(oid(OID_COMMON_NAME), utf8String(COMMON_NAME))),
  );

  const tbsCertificate = sequence(
    der(0xa0, integer(Buffer.from([2]))), // version 3
    integer(serialNumber),
    signatureAlgorithm,
    name,
    sequence(
      time(new Date(now.getTime() - VALIDITY_BEFORE_MS)),
      time(new Date(now.getTime() + VALIDITY_AFTER_MS)),
    ),
    name,
    publicKey.export({ type: "spki", format: "der" }),
  );

  const signature = sign("sha256", tbsCertificate, privateKey);

  const certificate = sequence(
    tbsCertificate,
    signatureAlgorithm,
    bitString(signature),
  );

  return {
    cert: toPem("CERTIFICATE", certificate),
    key: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
    fingerprint: createHash("sha256").update(certificate).digest("hex"),
  };
}
