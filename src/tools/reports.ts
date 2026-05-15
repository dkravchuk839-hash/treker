import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import { getDb, REPORTS_DIR } from '../db.js';
import type { Project, WorkSession, KmEntry } from '../types.js';

export const generatePdfReportSchema = z.object({
  project_id: z.number().int().positive(),
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date_from must be in YYYY-MM-DD format'),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date_to must be in YYYY-MM-DD format'),
  output_path: z.string().optional(),
});

function formatEur(amount: number): string {
  return `€${amount.toFixed(2)}`;
}

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-');
  return `${day}.${month}.${year}`;
}

export async function generatePdfReport(
  input: z.infer<typeof generatePdfReportSchema>
): Promise<string> {
  const db = getDb();

  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(input.project_id) as Project | undefined;
  if (!project) {
    throw new Error(`Project with id ${input.project_id} not found`);
  }

  const workSessions = db.prepare(`
    SELECT * FROM work_sessions
    WHERE project_id = ? AND date >= ? AND date <= ?
    ORDER BY date ASC, start_time ASC
  `).all(input.project_id, input.date_from, input.date_to) as WorkSession[];

  const kmEntries = db.prepare(`
    SELECT * FROM km_entries
    WHERE project_id = ? AND date >= ? AND date <= ?
    ORDER BY date ASC
  `).all(input.project_id, input.date_from, input.date_to) as KmEntry[];

  const totalHours = workSessions.reduce((sum, s) => sum + s.hours, 0);
  const totalWorkCost = workSessions.reduce((sum, s) => sum + s.total_eur, 0);
  const totalKm = kmEntries.reduce((sum, e) => sum + e.km, 0);
  const totalKmCost = kmEntries.reduce((sum, e) => sum + e.total_eur, 0);
  const totalCost = totalWorkCost + totalKmCost;

  // Determine output path
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const defaultFileName = `report_project_${input.project_id}_${timestamp}.pdf`;
  const outputPath = input.output_path || path.join(REPORTS_DIR, defaultFileName);

  // Ensure output directory exists
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const stream = fs.createWriteStream(outputPath);

    doc.pipe(stream);

    // Colors
    const PRIMARY = '#1a5276';
    const SECONDARY = '#2980b9';
    const LIGHT_GRAY = '#f2f3f4';
    const DARK_GRAY = '#333333';
    const TEXT_GRAY = '#555555';

    // === HEADER ===
    doc.rect(0, 0, doc.page.width, 120).fill(PRIMARY);

    doc.fillColor('white').fontSize(22).font('Helvetica-Bold')
      .text('CONSTRUCTION WORK REPORT', 50, 30);

    doc.fontSize(11).font('Helvetica')
      .text(`Project: ${project.name}`, 50, 60)
      .text(`Period: ${formatDate(input.date_from)} – ${formatDate(input.date_to)}`, 50, 78)
      .text(`Generated: ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString('en-GB')}`, 50, 96);

    // === PROJECT DETAILS ===
    doc.fillColor(DARK_GRAY).moveDown(3);

    const detailsY = 140;
    doc.rect(50, detailsY, doc.page.width - 100, 80)
      .fillAndStroke(LIGHT_GRAY, '#cccccc');

    doc.fillColor(DARK_GRAY).fontSize(12).font('Helvetica-Bold')
      .text('Project Details', 65, detailsY + 10);

    doc.fontSize(10).font('Helvetica').fillColor(TEXT_GRAY)
      .text(`Address: ${project.address}`, 65, detailsY + 28);

    if (project.lat !== null && project.lng !== null) {
      doc.text(`Geolocation: ${project.lat.toFixed(6)}, ${project.lng.toFixed(6)}`, 65, detailsY + 44);
    }

    doc.text(`Project ID: #${project.id}`, 65, detailsY + 60);

    // === WORK SESSIONS TABLE ===
    let currentY = detailsY + 100;

    doc.fillColor(PRIMARY).fontSize(14).font('Helvetica-Bold')
      .text('Work Sessions', 50, currentY);

    currentY += 25;

    if (workSessions.length === 0) {
      doc.fillColor(TEXT_GRAY).fontSize(10).font('Helvetica')
        .text('No work sessions recorded for this period.', 50, currentY);
      currentY += 20;
    } else {
      // Table header
      const wsColWidths = [70, 65, 65, 55, 65, 70];
      const wsHeaders = ['Date', 'Start', 'End', 'Hours', 'Rate (€/h)', 'Total'];
      const tableWidth = doc.page.width - 100;

      doc.rect(50, currentY, tableWidth, 20).fill(SECONDARY);
      doc.fillColor('white').fontSize(9).font('Helvetica-Bold');

      let colX = 55;
      wsHeaders.forEach((header, i) => {
        doc.text(header, colX, currentY + 5, { width: wsColWidths[i], align: 'left' });
        colX += wsColWidths[i];
      });

      currentY += 20;

      // Table rows
      workSessions.forEach((session, idx) => {
        if (currentY > doc.page.height - 150) {
          doc.addPage();
          currentY = 50;
        }

        const rowColor = idx % 2 === 0 ? 'white' : LIGHT_GRAY;
        doc.rect(50, currentY, tableWidth, 18).fill(rowColor);

        doc.fillColor(DARK_GRAY).fontSize(9).font('Helvetica');
        colX = 55;
        const rowData = [
          formatDate(session.date),
          session.start_time,
          session.end_time,
          session.hours.toFixed(2),
          formatEur(session.hourly_rate_eur),
          formatEur(session.total_eur),
        ];
        rowData.forEach((cell, i) => {
          doc.text(cell, colX, currentY + 4, { width: wsColWidths[i], align: 'left' });
          colX += wsColWidths[i];
        });

        if (session.notes) {
          currentY += 18;
          doc.rect(50, currentY, tableWidth, 14).fill(idx % 2 === 0 ? 'white' : LIGHT_GRAY);
          doc.fillColor(TEXT_GRAY).fontSize(8).font('Helvetica-Oblique')
            .text(`  Note: ${session.notes}`, 55, currentY + 2, { width: tableWidth - 10 });
        }

        currentY += 18;
      });

      // Work sessions subtotal
      doc.rect(50, currentY, tableWidth, 20).fill('#d5e8f5');
      doc.fillColor(PRIMARY).fontSize(9).font('Helvetica-Bold');
      doc.text(
        `Total: ${totalHours.toFixed(2)} hours`,
        55, currentY + 5,
        { width: 300 }
      );
      doc.text(
        formatEur(totalWorkCost),
        55 + wsColWidths[0] + wsColWidths[1] + wsColWidths[2] + wsColWidths[3] + wsColWidths[4],
        currentY + 5,
        { width: wsColWidths[5] }
      );
      currentY += 30;
    }

    // === KM ENTRIES TABLE ===
    if (currentY > doc.page.height - 200) {
      doc.addPage();
      currentY = 50;
    }

    doc.fillColor(PRIMARY).fontSize(14).font('Helvetica-Bold')
      .text('Kilometer Entries', 50, currentY);

    currentY += 25;

    if (kmEntries.length === 0) {
      doc.fillColor(TEXT_GRAY).fontSize(10).font('Helvetica')
        .text('No kilometer entries recorded for this period.', 50, currentY);
      currentY += 20;
    } else {
      const kmColWidths = [80, 70, 80, 100, 80];
      const kmHeaders = ['Date', 'Km', 'Rate (€/km)', 'Description', 'Total'];
      const tableWidth = doc.page.width - 100;

      doc.rect(50, currentY, tableWidth, 20).fill(SECONDARY);
      doc.fillColor('white').fontSize(9).font('Helvetica-Bold');

      let colX = 55;
      kmHeaders.forEach((header, i) => {
        doc.text(header, colX, currentY + 5, { width: kmColWidths[i], align: 'left' });
        colX += kmColWidths[i];
      });

      currentY += 20;

      kmEntries.forEach((entry, idx) => {
        if (currentY > doc.page.height - 150) {
          doc.addPage();
          currentY = 50;
        }

        const rowColor = idx % 2 === 0 ? 'white' : LIGHT_GRAY;
        doc.rect(50, currentY, tableWidth, 18).fill(rowColor);

        doc.fillColor(DARK_GRAY).fontSize(9).font('Helvetica');
        colX = 55;
        const rowData = [
          formatDate(entry.date),
          entry.km.toFixed(1),
          formatEur(entry.rate_per_km_eur),
          entry.description || '-',
          formatEur(entry.total_eur),
        ];
        rowData.forEach((cell, i) => {
          doc.text(cell, colX, currentY + 4, { width: kmColWidths[i], align: 'left' });
          colX += kmColWidths[i];
        });

        currentY += 18;
      });

      // Km subtotal
      doc.rect(50, currentY, tableWidth, 20).fill('#d5e8f5');
      doc.fillColor(PRIMARY).fontSize(9).font('Helvetica-Bold');
      doc.text(
        `Total: ${totalKm.toFixed(1)} km`,
        55, currentY + 5,
        { width: 300 }
      );
      doc.text(
        formatEur(totalKmCost),
        55 + kmColWidths[0] + kmColWidths[1] + kmColWidths[2] + kmColWidths[3],
        currentY + 5,
        { width: kmColWidths[4] }
      );
      currentY += 30;
    }

    // === SUMMARY BOX ===
    if (currentY > doc.page.height - 180) {
      doc.addPage();
      currentY = 50;
    }

    currentY += 10;
    const summaryHeight = 120;
    doc.rect(50, currentY, doc.page.width - 100, summaryHeight)
      .fillAndStroke('#eaf4fb', SECONDARY);

    doc.fillColor(PRIMARY).fontSize(14).font('Helvetica-Bold')
      .text('SUMMARY', 65, currentY + 12);

    doc.fontSize(11).font('Helvetica').fillColor(DARK_GRAY);

    const summaryLeft = 65;
    const summaryRight = doc.page.width / 2 + 20;
    const lineH = 20;
    const summaryStart = currentY + 35;

    doc.text(`Total Work Hours:`, summaryLeft, summaryStart)
      .text(`${totalHours.toFixed(2)} h`, summaryRight, summaryStart);

    doc.text(`Work Cost:`, summaryLeft, summaryStart + lineH)
      .text(formatEur(totalWorkCost), summaryRight, summaryStart + lineH);

    doc.text(`Total Kilometers:`, summaryLeft, summaryStart + lineH * 2)
      .text(`${totalKm.toFixed(1)} km`, summaryRight, summaryStart + lineH * 2);

    doc.text(`Travel Cost:`, summaryLeft, summaryStart + lineH * 3)
      .text(formatEur(totalKmCost), summaryRight, summaryStart + lineH * 3);

    // Total line
    const totalY = summaryStart + lineH * 4;
    doc.moveTo(summaryLeft, totalY - 5).lineTo(doc.page.width - 65, totalY - 5)
      .strokeColor(SECONDARY).stroke();

    doc.fillColor(PRIMARY).fontSize(13).font('Helvetica-Bold')
      .text(`TOTAL COST:`, summaryLeft, totalY)
      .text(formatEur(totalCost), summaryRight, totalY);

    // === FOOTER ===
    const footerY = doc.page.height - 40;
    doc.rect(0, footerY - 10, doc.page.width, 50).fill('#f8f9fa');

    doc.fillColor(TEXT_GRAY).fontSize(8).font('Helvetica')
      .text(
        `Construction Tracker MCP | Generated on ${new Date().toISOString()} | Project: ${project.name}`,
        50, footerY,
        { align: 'center', width: doc.page.width - 100 }
      );

    doc.end();

    stream.on('finish', () => resolve(outputPath));
    stream.on('error', reject);
  });
}
