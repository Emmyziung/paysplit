import { createRequire } from "node:module";
import { transactionLabels } from "@paysplit/contracts/transactions";
import PDFDocument from "pdfkit";
import type { createTransactions } from "./transactions.service.ts";

type Reporting = ReturnType<typeof createTransactions>;
type Receipt = Awaited<ReturnType<Reporting["receipt"]>>;
type Statement = Awaited<ReturnType<Reporting["statement"]>>;
const require = createRequire(import.meta.url);
const font = require.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff");
const timestamp = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

function amount(value: bigint | string) {
  const minor = BigInt(value);
  const absolute = minor < 0n ? -minor : minor;
  return `${minor < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

function csvText(value: string) {
  const safe = /^[\s]*[=+\-@\t\r\n]/u.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function statementCsv(statement: Statement) {
  const { from, to, opening, closing, entries } = statement;
  const rows = [
    ["PaySplit salary account statement", from, to, "Africa/Lagos", "NGN"],
    ["Opening balance (NGN)", amount(opening)],
    ["Closing balance (NGN)", amount(closing)],
    ["Posted time (Lagos)", "Reference", "Description", "Source", "Destination", "Credit (NGN)", "Debit (NGN)", "Balance (NGN)"],
    ...entries.map(({ transaction, postedAt, balance }) => {
      const principal = amount(transaction.amountMinor);
      return [
        csvText(timestamp.format(postedAt)), csvText(transaction.reference), csvText(transactionLabels[transaction.type]),
        csvText(transaction.source), csvText(transaction.destination),
        transaction.direction === "incoming" ? principal : "", transaction.direction === "outgoing" ? principal : "", amount(balance),
      ];
    }),
  ];
  return `${rows.map((row) => row.join(",")).join("\r\n")}\r\n`;
}

function createPdf(title: string, paragraphs: { text: string; heading?: boolean }[]) {
  return new Promise<Buffer>((resolve, reject) => {
    const document = new PDFDocument({
      size: "A4", margin: 52, pdfVersion: "1.7", tagged: true, displayTitle: true, lang: "en-NG",
      info: { Title: title, Author: "PaySplit" },
    });
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.once("error", reject);
    document.once("end", () => resolve(Buffer.concat(chunks)));
    document.font(font);
    const structure = document.struct("Document");
    document.addStructure(structure);
    structure.add(document.struct("H1", {}, () => { document.fontSize(20).text(title).moveDown(); }));
    for (const { text, heading } of paragraphs) {
      structure.add(document.struct(heading ? "H2" : "P", {}, () => {
        document.fontSize(heading ? 14 : 11).text(text.replace(/[^\S\n]+/gu, " "), { lineGap: 3 }).moveDown();
      }));
    }
    structure.end();
    document.end();
  });
}

export function receiptPdf({ transaction, postedAt }: Receipt) {
  const paragraphs = [
    { text: transactionLabels[transaction.type], heading: true },
    { text: `Reference: ${transaction.reference}\nAmount: NGN ${amount(transaction.amountMinor)}\nStatus: ${transaction.status}` },
    { text: `Transaction time: ${timestamp.format(new Date(transaction.occurredAt))} (Lagos)\nPosted time: ${timestamp.format(postedAt)} (Lagos)` },
    { text: `Source: ${transaction.source}\nDestination: ${transaction.destination}` },
  ];
  if (transaction.customerFeeMinor && transaction.customerFeeMinor !== "0") {
    paragraphs.push({ text: `Customer fee: NGN ${amount(transaction.customerFeeMinor)}` });
  }
  return createPdf("PaySplit transaction receipt", paragraphs);
}

export function statementPdf({ from, to, opening, closing, entries }: Statement) {
  return createPdf("PaySplit salary account statement", [
    { text: `${from} to ${to} (Africa/Lagos)\nOpening balance: NGN ${amount(opening)}\nClosing balance: NGN ${amount(closing)}` },
    { text: "Posted transactions", heading: true },
    ...(entries.length ? entries.map(({ transaction, postedAt, balance }) => ({
      text: `${timestamp.format(postedAt)} | ${transactionLabels[transaction.type]}\nReference: ${transaction.reference}\n${transaction.source} to ${transaction.destination}\n${transaction.direction === "incoming" ? "Credit" : "Debit"}: NGN ${amount(transaction.amountMinor)} | Balance: NGN ${amount(balance)}`,
    })) : [{ text: "No transactions were posted in this period." }]),
  ]);
}
