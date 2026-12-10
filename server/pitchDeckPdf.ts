import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import { PITCH_DECK_PLAYBOOK, type PitchSectionBlock } from './pitchDeckContent.js';

// SHA-256 of the authorized 8-digit access PIN (plaintext PIN is never embedded in client bundles)
const DEFAULT_PIN_SHA256 = '8fa4fb51d2ec23375706d3119d67dfaab510c721155edbb29d33535eb40d52c7';

export function verifyPitchDeckPin(candidatePin: string): boolean {
  const normalized = candidatePin.trim();
  if (!normalized || normalized.length > 64) return false;

  const envPin = process.env.PITCH_DECK_PIN?.trim();
  const expectedHex = envPin
    ? crypto.createHash('sha256').update(envPin, 'utf8').digest('hex')
    : DEFAULT_PIN_SHA256;

  const actualBuf = Buffer.from(crypto.createHash('sha256').update(normalized, 'utf8').digest('hex'), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

const CD = {
  black: '#030509',
  midnight: '#080F1D',
  surface: '#101827',
  ivory: '#F4F3EF',
  silver: '#D9E0E8',
  muted: '#929CAB',
  platinum: '#AAB7C8',
  gold: '#C8A96B',
  blue: '#315D91',
  violet: '#6550A0',
  border: '#252F3D',
  lightBorder: '#CBD5E1',
  lightInk: '#080F1D',
  lightMuted: '#334155',
} as const;

const PALETTE_SWATCHES = [
  { name: 'Infinite Black', hex: '#030509' },
  { name: 'Midnight Navy', hex: '#080F1D' },
  { name: 'Cloud Silver', hex: '#D9E0E8' },
  { name: 'Eternal Ivory', hex: '#F4F3EF' },
  { name: 'Royal Platinum', hex: '#AAB7C8' },
  { name: 'Dynasty Gold', hex: '#C8A96B' },
  { name: 'Cosmic Blue', hex: '#315D91' },
  { name: 'Nebula Violet', hex: '#6550A0' },
];

let cachedPdfBuffer: Buffer | null = null;

export async function generatePitchDeckPdfBuffer(): Promise<Buffer> {
  if (cachedPdfBuffer) {
    return cachedPdfBuffer;
  }

  const pb = PITCH_DECK_PLAYBOOK;

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 62, bottom: 56, left: 48, right: 48 },
    bufferPages: true,
    info: {
      Title: 'Cloud Dynasty — Jury Presentation & Pitch Deck Playbook',
      Author: 'Cloud Dynasty Space Weather Intelligence',
      Subject: 'Verified Jury Evaluation, Live Demo Script, Architecture & Q&A Playbook',
      Keywords: 'Cloud Dynasty, Space Weather, NASA DONKI, NOAA SWPC, Pitch Deck',
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const pageThemes: Array<'dark' | 'light'> = ['dark'];
  let activeTheme: 'dark' | 'light' = 'dark';

  const paintPageBackground = (theme: 'dark' | 'light') => {
    const w = doc.page.width;
    const h = doc.page.height;
    doc.save();
    doc.rect(0, 0, w, h).fill(theme === 'dark' ? CD.black : CD.ivory);
    // Subtle outer hairline frame
    doc
      .rect(20, 20, w - 40, h - 40)
      .lineWidth(0.75)
      .strokeColor(theme === 'dark' ? CD.border : CD.lightBorder)
      .stroke();
    doc.restore();
  };

  paintPageBackground('dark');

  doc.on('pageAdded', () => {
    pageThemes.push(activeTheme);
    paintPageBackground(activeTheme);
    doc.y = 64;
  });

  const contentW = doc.page.width - 96;
  const bottomLimit = doc.page.height - 62;

  const newThemedPage = (theme: 'dark' | 'light') => {
    activeTheme = theme;
    doc.addPage();
  };

  const ensureSpace = (needed: number, theme: 'dark' | 'light' = activeTheme) => {
    if (doc.y + needed > bottomLimit) {
      newThemedPage(theme);
    }
  };

  const drawSectionEyebrow = (eyebrow: string, title: string, theme: 'dark' | 'light' = activeTheme) => {
    ensureSpace(64, theme);
    doc
      .font('Courier-Bold')
      .fontSize(8.5)
      .fillColor(theme === 'dark' ? CD.gold : CD.blue)
      .text(eyebrow.toUpperCase(), 48, doc.y, { width: contentW, characterSpacing: 1.4 });
    doc.moveDown(0.25);
    doc
      .font('Times-Bold')
      .fontSize(20)
      .fillColor(theme === 'dark' ? CD.ivory : CD.black)
      .text(title, 48, doc.y, { width: contentW });
    doc.moveDown(0.25);
    doc
      .moveTo(48, doc.y)
      .lineTo(48 + contentW, doc.y)
      .lineWidth(0.8)
      .strokeColor(theme === 'dark' ? CD.border : CD.lightBorder)
      .stroke();
    doc.moveDown(0.55);
  };

  const drawBlocks = (blocks: PitchSectionBlock[], theme: 'dark' | 'light' = activeTheme) => {
    const titleColor = theme === 'dark' ? CD.ivory : CD.black;
    const textColor = theme === 'dark' ? CD.silver : CD.lightInk;
    const accentColor = theme === 'dark' ? CD.gold : CD.blue;
    const cardBg = theme === 'dark' ? CD.midnight : '#FFFFFF';
    const cardBorder = theme === 'dark' ? CD.border : CD.lightBorder;

    for (const block of blocks) {
      ensureSpace(48, theme);
      doc
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .fillColor(accentColor)
        .text(block.heading, 48, doc.y, { width: contentW });
      doc.moveDown(0.3);

      if (block.paragraphs) {
        for (const p of block.paragraphs) {
          const h = doc.font('Helvetica').fontSize(9.8).heightOfString(p, { width: contentW - 24, lineGap: 3 });
          ensureSpace(h + 22, theme);
          const boxTop = doc.y;
          doc.save();
          doc
            .roundedRect(48, boxTop, contentW, h + 16, 6)
            .fillAndStroke(cardBg, cardBorder);
          doc.restore();
          doc
            .font('Helvetica')
            .fontSize(9.8)
            .fillColor(textColor)
            .text(p, 60, boxTop + 8, { width: contentW - 24, lineGap: 3 });
          doc.y = boxTop + h + 22;
        }
      }

      if (block.bullets) {
        for (const b of block.bullets) {
          const h = doc.font('Helvetica').fontSize(9.6).heightOfString(b, { width: contentW - 18, lineGap: 2.5 });
          ensureSpace(h + 10, theme);
          const rowY = doc.y;
          doc
            .circle(53, rowY + 5, 2)
            .fill(accentColor);
          doc
            .font('Helvetica')
            .fontSize(9.6)
            .fillColor(titleColor)
            .text(b, 62, rowY, { width: contentW - 18, lineGap: 2.5 });
          doc.y = Math.max(doc.y + 4, rowY + h + 6);
        }
        doc.moveDown(0.3);
      }
    }
  };

  // =========================================================================
  // COVER PAGE — 01 · THE ENTRANCE (Celestial Sovereignty)
  // =========================================================================
  const cx = doc.page.width / 2;
  doc.save();
  // Emblem concentric rings
  doc.circle(cx, 138, 42).lineWidth(1.2).strokeColor(CD.gold).stroke();
  doc.circle(cx, 138, 28).lineWidth(0.75).strokeColor(CD.platinum).stroke();
  doc.circle(cx, 138, 12).lineWidth(1).strokeColor(CD.blue).stroke();
  doc.circle(cx, 138, 3.5).fill(CD.gold);
  // Subtle compass crosshairs
  doc.moveTo(cx - 52, 138).lineTo(cx + 52, 138).lineWidth(0.5).strokeColor(CD.border).stroke();
  doc.moveTo(cx, 86).lineTo(cx, 190).lineWidth(0.5).strokeColor(CD.border).stroke();
  doc.restore();

  doc
    .font('Courier-Bold')
    .fontSize(9)
    .fillColor(CD.gold)
    .text('CLOUD DYNASTY · EXECUTIVE JURY PITCH PLAYBOOK', 48, 208, {
      width: contentW,
      align: 'center',
      characterSpacing: 1.8,
    });

  doc
    .font('Times-Bold')
    .fontSize(31)
    .fillColor(CD.ivory)
    .text('We were never made to fit the sky.', 48, 238, {
      width: contentW,
      align: 'center',
    });

  doc
    .font('Times-Italic')
    .fontSize(15)
    .fillColor(CD.silver)
    .text(pb.brand.tagline + '  —  ' + pb.brand.signature, 48, 288, {
      width: contentW,
      align: 'center',
    });

  // Architectural midnight card on cover
  doc.save();
  doc.roundedRect(56, 336, contentW - 16, 152, 10).fillAndStroke(CD.midnight, CD.border);
  doc.restore();

  doc
    .font('Courier-Bold')
    .fontSize(8.5)
    .fillColor(CD.gold)
    .text('CONFIDENTIAL EVALUATION BRIEF · SPACE WEATHER INTELLIGENCE', 74, 354, {
      width: contentW - 52,
      characterSpacing: 1.1,
    });

  doc
    .font('Helvetica')
    .fontSize(10.2)
    .fillColor(CD.silver)
    .text(
      'Prepared from a full code-level audit of the Cloud Dynasty platform: 11-feed NOAA SWPC, NASA DONKI & Open-Meteo ingestion, strict epistemic provenance separation, Google Gemini + Groq LPU responsible AI cascade, SQLite WAL persistence, Python FastAPI parity, Verilog-2001 FSM/TMR RTL, and 60 verified automated tests.',
      74,
      374,
      { width: contentW - 52, lineGap: 3.5 }
    );

  doc
    .font('Courier')
    .fontSize(8.5)
    .fillColor(CD.platinum)
    .text(
      'CONTENTS:  Step 1 Audit · Step 2 13-Step Flow · Step 3 Spoken Script · Step 4 Live Demo · Step 5 32 Jury Q&As · Step 6 Competitive Edge · Step 7 Strategy · Step 8 Jury Scorecard',
      74,
      446,
      { width: contentW - 52, lineGap: 2.5 }
    );

  // Signature Color Architecture strip on cover
  doc
    .font('Courier-Bold')
    .fontSize(8.5)
    .fillColor(CD.gold)
    .text('02 · CELESTIAL SOVEREIGNTY COLOUR ARCHITECTURE', 48, 520, {
      width: contentW,
      characterSpacing: 1.2,
    });

  const swatchW = (contentW - 7 * 6) / 8;
  PALETTE_SWATCHES.forEach((sw, idx) => {
    const sx = 48 + idx * (swatchW + 6);
    doc.save();
    doc.roundedRect(sx, 540, swatchW, 34, 4).fillAndStroke(sw.hex, CD.border);
    doc.restore();
    doc
      .font('Helvetica-Bold')
      .fontSize(6.6)
      .fillColor(CD.ivory)
      .text(sw.name, sx, 580, { width: swatchW, align: 'center' });
    doc
      .font('Courier')
      .fontSize(6.4)
      .fillColor(CD.gold)
      .text(sw.hex, sx, 591, { width: swatchW, align: 'center' });
  });

  // Seven Pillars footer strip on cover
  doc.save();
  doc.roundedRect(56, 636, contentW - 16, 118, 8).fillAndStroke(CD.surface, CD.border);
  doc.restore();
  doc
    .font('Courier-Bold')
    .fontSize(8)
    .fillColor(CD.gold)
    .text('THE SEVEN PILLARS OF CLOUD DYNASTY', 74, 650, { width: contentW - 52, characterSpacing: 1.2 });
  doc
    .font('Helvetica')
    .fontSize(8.8)
    .fillColor(CD.silver)
    .text(
      '01 The Entrance (Hero & Scales)   ·   02 The Identity (Science & Provenance)   ·   03 The Empire (11-Feed Telemetry & Events)\n' +
        '04 The Creation (Responsible AI Studio)   ·   05 The Vision (Light Realm Classroom)   ·   06 The Legacy (Analytics & Architecture)\n' +
        '07 The Connection (Deliverables, Exports & Verification)',
      74,
      670,
      { width: contentW - 52, lineGap: 4 }
    );
  doc
    .font('Times-Italic')
    .fontSize(10)
    .fillColor(CD.platinum)
    .text(pb.brand.philosophy, 74, 728, { width: contentW - 52, align: 'right' });

  // =========================================================================
  // PAGES 2+: STEPS 1 TO 4 (Obsidian Dark Realm)
  // =========================================================================
  newThemedPage('dark');
  drawSectionEyebrow('STEP 1 · PROJECT DEEP-DIVE', 'Understanding Cloud Dynasty — Verified Codebase Audit', 'dark');
  drawBlocks(pb.step1ProjectAnalysis, 'dark');

  newThemedPage('dark');
  drawSectionEyebrow('STEP 2 · PRESENTATION STRUCTURE', 'Complete 13-Step Jury Presentation Flow', 'dark');
  drawBlocks(pb.step2PresentationFlow, 'dark');

  newThemedPage('dark');
  drawSectionEyebrow('STEP 3 · DELIVERY SCRIPT', 'Word-for-Word Natural Speaking Script (~8 Minutes)', 'dark');
  drawBlocks(pb.step3SpeakingScript, 'dark');

  newThemedPage('dark');
  drawSectionEyebrow('STEP 4 · LIVE DEMO PLAYBOOK', 'Screen-Share Choreography, Guardrails & Backup Plan', 'dark');
  drawBlocks(pb.step4LiveDemoPlaybook, 'dark');

  // =========================================================================
  // LIGHT REALM SECTION — STEP 5: 32 STRICT JURY Q&As (Eternal Ivory #F4F3EF)
  // =========================================================================
  newThemedPage('light');
  drawSectionEyebrow(
    '05 · THE LIGHT REALM · STEP 5 JURY Q&A DEFENSE',
    'Not everything extraordinary lives in darkness — 32 Jury Questions & Answers',
    'light'
  );

  for (const qa of pb.step5JuryQas) {
    const qText = `Q${qa.id} [${qa.category}]: ${qa.question}`;
    const aText = `Answer: ${qa.answer}`;
    const qH = doc.font('Helvetica-Bold').fontSize(9.5).heightOfString(qText, { width: contentW - 22 });
    const aH = doc.font('Helvetica').fontSize(9.1).heightOfString(aText, { width: contentW - 22, lineGap: 2 });
    const cardH = qH + aH + 22;

    ensureSpace(cardH + 8, 'light');
    const topY = doc.y;
    doc.save();
    doc.roundedRect(48, topY, contentW, cardH, 6).fillAndStroke('#FFFFFF', CD.lightBorder);
    doc.restore();

    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(CD.blue)
      .text(qText, 59, topY + 8, { width: contentW - 22 });
    doc
      .font('Helvetica')
      .fontSize(9.1)
      .fillColor(CD.lightInk)
      .text(aText, 59, topY + 12 + qH, { width: contentW - 22, lineGap: 2 });

    doc.y = topY + cardH + 8;
  }

  // =========================================================================
  // DARK REALM SECTION — STEPS 6, 7, 8 (Strategy & Honest Scorecard)
  // =========================================================================
  newThemedPage('dark');
  drawSectionEyebrow('STEP 6 · MARKET & TECHNICAL DIFFERENTIATION', 'Competitive Analysis, USPs & Honest Weaknesses', 'dark');
  drawBlocks(pb.step6CompetitiveAnalysis, 'dark');

  newThemedPage('dark');
  drawSectionEyebrow('STEP 7 · PRESENTATION STRATEGY', 'Ideal 11-Slide Timing, Opening Hook & Online Delivery', 'dark');

  // Slide timing table
  for (const s of pb.step7PresentationStrategy.slides) {
    const titleH = doc.font('Helvetica-Bold').fontSize(8.8).heightOfString(s.title, { width: 162 });
    const takeawayH = doc.font('Helvetica').fontSize(8.4).heightOfString(s.keyTakeaway, { width: contentW - 274 });
    const rowH = Math.max(26, Math.max(titleH, takeawayH) + 14);
    ensureSpace(rowH + 6, 'dark');
    const ry = doc.y;
    doc.save();
    doc.roundedRect(48, ry, contentW, rowH, 4).fillAndStroke(CD.midnight, CD.border);
    doc.restore();
    doc
      .font('Courier-Bold')
      .fontSize(8.5)
      .fillColor(CD.gold)
      .text(`S${String(s.slideNo).padStart(2, '0')} · ${s.durationSec}s`, 56, ry + 8, { width: 70, lineBreak: false });
    doc
      .font('Helvetica-Bold')
      .fontSize(8.8)
      .fillColor(CD.ivory)
      .text(s.title, 130, ry + 7, { width: 162 });
    doc
      .font('Helvetica')
      .fontSize(8.4)
      .fillColor(CD.silver)
      .text(s.keyTakeaway, 304, ry + 7, { width: contentW - 266 });
    doc.y = ry + rowH + 5;
  }

  doc.moveDown(0.5);
  drawBlocks(
    [
      { heading: 'High-Impact Opening Hook', paragraphs: [pb.step7PresentationStrategy.openingHook] },
      { heading: 'Memorable Closing Statement', paragraphs: [pb.step7PresentationStrategy.closingStatement] },
      { heading: 'Online Screen-Sharing & Delivery Rules', bullets: pb.step7PresentationStrategy.deliveryTips },
    ],
    'dark'
  );

  newThemedPage('dark');
  drawSectionEyebrow('STEP 8 · HONEST JURY EVALUATION', 'Realistic Hackathon Jury Scorecard & Actionable Upgrades', 'dark');

  // Overall banner
  ensureSpace(64, 'dark');
  const bannerY = doc.y;
  doc.save();
  doc.roundedRect(48, bannerY, contentW, 50, 8).fillAndStroke(CD.surface, CD.gold);
  doc.restore();
  doc
    .font('Courier-Bold')
    .fontSize(9)
    .fillColor(CD.gold)
    .text('COMPOSITE VERDICT', 62, bannerY + 10, { width: contentW - 28 });
  doc
    .font('Times-Bold')
    .fontSize(15)
    .fillColor(CD.ivory)
    .text(pb.step8JuryEvaluation.overallScoreText, 62, bannerY + 24, { width: contentW - 28 });
  doc.y = bannerY + 60;

  for (const item of pb.step8JuryEvaluation.scores) {
    const rH = doc.font('Helvetica').fontSize(8.8).heightOfString(item.rationale, { width: contentW - 24 });
    const boxH = rH + 34;
    ensureSpace(boxH + 8, 'dark');
    const topY = doc.y;
    doc.save();
    doc.roundedRect(48, topY, contentW, boxH, 6).fillAndStroke(CD.midnight, CD.border);
    doc.restore();

    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(CD.ivory)
      .text(item.criterion, 60, topY + 8, { width: 225, lineBreak: false });
    doc
      .font('Courier-Bold')
      .fontSize(10)
      .fillColor(CD.gold)
      .text(`${item.score.toFixed(1)} / ${item.maxScore}`, 48 + contentW - 90, topY + 8, {
        width: 78,
        align: 'right',
        lineBreak: false,
      });

    // Progress track
    const barW = 120;
    const barX = 295;
    doc.save();
    doc.roundedRect(barX, topY + 11, barW, 6, 3).fill(CD.black);
    doc.roundedRect(barX, topY + 11, Math.round((item.score / item.maxScore) * barW), 6, 3).fill(CD.gold);
    doc.restore();

    doc
      .font('Helvetica')
      .fontSize(8.8)
      .fillColor(CD.silver)
      .text(item.rationale, 60, topY + 25, { width: contentW - 24 });

    doc.y = topY + boxH + 7;
  }

  doc.moveDown(0.4);
  drawBlocks(
    [
      { heading: 'Honest Jury Summary', paragraphs: [pb.step8JuryEvaluation.verdictSummary] },
      { heading: 'Top Actionable Improvements Before Evaluation', bullets: pb.step8JuryEvaluation.actionableUpgrades },
    ],
    'dark'
  );

  // Stamp running header & page footer across all pages
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const theme = pageThemes[i] ?? 'dark';
    const isLight = theme === 'light';
    if (i > 0) {
      doc
        .font('Courier')
        .fontSize(7.5)
        .fillColor(isLight ? CD.lightMuted : CD.muted)
        .text('CLOUD DYNASTY · SPACE WEATHER INTELLIGENCE · JURY PITCH PLAYBOOK', 48, 32, {
          width: contentW,
          lineBreak: false,
        });
    }
    doc
      .font('Courier')
      .fontSize(7.5)
      .fillColor(isLight ? CD.lightMuted : CD.muted)
      .text(`Beyond Boundaries, Beyond Time   ·   Page ${i + 1} of ${range.count}`, 48, doc.page.height - 40, {
        width: contentW,
        align: 'right',
        lineBreak: false,
      });
  }

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });

  cachedPdfBuffer = buffer;
  return buffer;
}
