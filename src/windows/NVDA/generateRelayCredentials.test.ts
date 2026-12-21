import { connect, createServer } from "tls";
import { createHash, createPrivateKey, X509Certificate } from "crypto";
import type { AddressInfo } from "net";
import { generateRelayCredentials } from "./generateRelayCredentials";

describe("generateRelayCredentials", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  const credentials = generateRelayCredentials(now);
  const certificate = new X509Certificate(credentials.cert);

  it("should make a self-signed certificate for the relay", () => {
    expect(certificate.subject).toBe("CN=Guidepup NVDA relay");
    expect(certificate.issuer).toBe(certificate.subject);
    expect(certificate.verify(certificate.publicKey)).toBe(true);
  });

  it("should use an ECDSA P-256 key", () => {
    expect(certificate.publicKey.asymmetricKeyType).toBe("ec");
    expect(certificate.publicKey.asymmetricKeyDetails!.namedCurve).toBe(
      "prime256v1",
    );
  });

  it("should return the certificate's private key", () => {
    expect(certificate.checkPrivateKey(createPrivateKey(credentials.key))).toBe(
      true,
    );
  });

  it("should return the fingerprint in NVDA's form", () => {
    expect(credentials.fingerprint).toBe(
      createHash("sha256").update(certificate.raw).digest("hex"),
    );
    expect(credentials.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it("should be valid from an hour before now to 30 days after", () => {
    expect(new Date(certificate.validFrom)).toEqual(
      new Date("2026-12-11T11:00:00Z"),
    );
    expect(new Date(certificate.validTo)).toEqual(
      new Date("2027-01-10T12:00:00Z"),
    );
  });

  it("should default to the current time", () => {
    const validFrom = new Date(
      new X509Certificate(generateRelayCredentials().cert).validFrom,
    );

    expect(
      Math.abs(Date.now() - 60 * 60 * 1000 - validFrom.getTime()),
    ).toBeLessThan(5000);
  });

  it("should use UTCTime for dates through 2049", () => {
    const credentials = generateRelayCredentials(
      new Date("2049-12-31T12:00:00Z"),
    );
    const certificate = new X509Certificate(credentials.cert);

    expect(new Date(certificate.validFrom)).toEqual(
      new Date("2049-12-31T11:00:00Z"),
    );
  });

  it("should use GeneralizedTime for dates in 2050 and later", () => {
    const credentials = generateRelayCredentials(
      new Date("2050-01-01T12:00:00Z"),
    );
    const certificate = new X509Certificate(credentials.cert);

    expect(new Date(certificate.validFrom)).toEqual(
      new Date("2050-01-01T11:00:00Z"),
    );
    expect(new Date(certificate.validTo)).toEqual(
      new Date("2050-01-31T12:00:00Z"),
    );
  });

  it("should make a new key, serial number and fingerprint each time", () => {
    const other = generateRelayCredentials(now);
    const otherCertificate = new X509Certificate(other.cert);

    expect(other.key).not.toEqual(credentials.key);
    expect(other.fingerprint).not.toEqual(credentials.fingerprint);
    expect(otherCertificate.serialNumber).not.toEqual(certificate.serialNumber);
  });

  it("should make a positive serial number", () => {
    // The first byte is at most 0x7f, so the DER integer is positive.
    expect(parseInt(certificate.serialNumber.slice(0, 2), 16)).toBeLessThan(
      0x80,
    );
  });

  it("should work as a TLS server certificate", async () => {
    const server = createServer(
      { cert: credentials.cert, key: credentials.key },
      (socket) => socket.end(),
    );

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );

    const peerFingerprint = await new Promise<string>((resolve) => {
      const socket = connect(
        {
          port: (server.address() as AddressInfo).port,
          host: "127.0.0.1",
          rejectUnauthorized: false,
        },
        () => {
          resolve(
            createHash("sha256")
              .update(socket.getPeerX509Certificate()!.raw)
              .digest("hex"),
          );
          socket.destroy();
        },
      );
    });

    server.close();

    expect(peerFingerprint).toBe(credentials.fingerprint);
  });
});
