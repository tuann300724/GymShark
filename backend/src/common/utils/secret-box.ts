import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

/**
 * Mã hoá bí mật (API key bên thứ ba) trước khi lưu DB — AES-256-GCM.
 * Khoá lấy từ SECRET_BOX_KEY (khuyến nghị) hoặc JWT_SECRET, băm SHA-256 thành 32 byte.
 * Định dạng lưu: "v1:<iv b64>:<tag b64>:<ciphertext b64>".
 */
function key(): Buffer {
  const raw = process.env.SECRET_BOX_KEY || process.env.JWT_SECRET;
  if (!raw) throw new Error("Thiếu SECRET_BOX_KEY / JWT_SECRET để mã hoá khoá bí mật");
  return createHash("sha256").update(raw).digest();
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
}

export function openSecret(sealed: string): string {
  const [version, iv, tag, data] = sealed.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Khoá bí mật lưu sai định dạng");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** Che bớt khoá khi hiển thị: "abcd…wxyz" */
export function maskSecret(value: string, visible = 4): string {
  if (value.length <= visible * 2) return "•".repeat(value.length);
  return `${value.slice(0, visible)}••••••${value.slice(-visible)}`;
}
