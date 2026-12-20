export interface CertificateData {
  academyName: string;
  studentName: string;
  courseTitle: string;
  completionDate: string;
  code: string;
}

const CYRILLIC_MAP: Record<string, string> = {
  А: 'A', Б: 'B', В: 'V', Г: 'H', Ґ: 'G', Д: 'D', Е: 'E', Є: 'Ye', Ж: 'Zh',
  З: 'Z', И: 'Y', І: 'I', Ї: 'Yi', Й: 'Y', К: 'K', Л: 'L', М: 'M', Н: 'N',
  О: 'O', П: 'P', Р: 'R', С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'Kh', Ц: 'Ts',
  Ч: 'Ch', Ш: 'Sh', Щ: 'Shch', Ь: '', Ю: 'Yu', Я: 'Ya', Ы: 'Y', Э: 'E', Ё: 'Yo',
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh',
  з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'io',
  '’': "'", 'ʼ': "'", '–': '-', '—': '-', '«': '"', '»': '"', '…': '...',
};

export function toPdfAscii(input: string, maxLen = 72): string {
  let out = '';
  for (const ch of input) {
    if (ch in CYRILLIC_MAP) {
      out += CYRILLIC_MAP[ch];
    } else {
      const code = ch.charCodeAt(0);
      out += code >= 32 && code <= 126 ? ch : ' ';
    }
  }
  const normalized = out.replace(/\s+/g, ' ').trim();
  return normalized.length > maxLen ? `${normalized.slice(0, maxLen - 3)}...` : normalized;
}

function escapePdfString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function centeredText(font: 'F1' | 'F2', size: number, y: number, raw: string, width = 842): string {
  const text = toPdfAscii(raw, 80);
  const approxWidth = text.length * size * 0.5;
  const x = Math.max(48, Math.round((width - approxWidth) / 2));
  return `BT /${font} ${size} Tf ${x} ${y} Td (${escapePdfString(text)}) Tj ET`;
}

export function buildCertificatePdf(data: CertificateData): Uint8Array {
  const encoder = new TextEncoder();
  const contentLines = [
    // Subtle background & double border frame (A4 landscape: 842 x 595)
    '0.98 0.98 0.99 rg 0 0 842 595 re f',
    '0.12 0.25 0.45 RG 4 w 28 28 786 539 re S',
    '0.78 0.63 0.28 RG 1.5 w 40 40 762 515 re S',
    // Top academy banner
    '0.12 0.25 0.45 rg',
    centeredText('F2', 20, 485, data.academyName.toUpperCase()),
    '0.78 0.63 0.28 RG 1.5 w 271 468 m 571 468 l S',
    // Title
    '0.10 0.14 0.22 rg',
    centeredText('F2', 38, 412, 'CERTIFICATE OF COMPLETION'),
    '0.35 0.40 0.48 rg',
    centeredText('F1', 15, 368, 'This certifies that'),
    // Student name
    '0.12 0.25 0.45 rg',
    centeredText('F2', 30, 316, data.studentName),
    '0.78 0.63 0.28 RG 1 w 221 300 m 621 300 l S',
    // Course title
    '0.35 0.40 0.48 rg',
    centeredText('F1', 15, 260, 'has successfully completed the course'),
    '0.10 0.14 0.22 rg',
    centeredText('F2', 22, 218, data.courseTitle),
    // Date & code
    '0.25 0.30 0.38 rg',
    `BT /F1 12 Tf 72 98 Td (Issued: ${escapePdfString(toPdfAscii(data.completionDate, 32))}) Tj ET`,
    `BT /F2 12 Tf 545 98 Td (Code: ${escapePdfString(toPdfAscii(data.code, 32))}) Tj ET`,
    '0.50 0.55 0.62 rg',
    centeredText('F1', 10, 62, 'Verified by SkillFlow Academy LMS - portfolio author: ihorpelykh'),
  ];

  const stream = contentLines.join('\n');
  const streamBytes = encoder.encode(stream);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  let body = header;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(encoder.encode(body).length);
    body += obj;
  }

  const xrefOffset = encoder.encode(body).length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return encoder.encode(body + xref + trailer);
}
