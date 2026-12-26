import { createRequire } from 'node:module'
import PDFDocument from 'pdfkit'

const resolve = createRequire(import.meta.url).resolve
const fontPath = subset => resolve(`@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-${subset}-400-normal.woff`)
const timestamp = value => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
const ink = '#203b30'
const grey = '#52685d'

export function buildReceiptPdf(sale) {
  return new Promise((done, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Demo bill ${sale.number}` } })
    const pieces = []
    pdf.on('data', buffer => pieces.push(buffer))
    pdf.on('error', reject)
    pdf.on('end', () => done(Buffer.concat(pieces)))
    pdf.registerFont('Latin', fontPath('latin')).registerFont('Hindi', fontPath('devanagari'))
    let y = 0
    let page = 0
    function text(value, x, top, width, size = 10, right = false, color = ink) {
      pdf.font('Latin').fontSize(size).fillColor(color)
        .text(String(value), x, top, { width, lineBreak: false, align: right ? 'right' : 'left' })
    }
    function line() {
      pdf.moveTo(40, y).lineTo(555, y).strokeColor('#d3dfd6').stroke()
      y += 8
    }
    function header() {
      if (page++) pdf.addPage()
      text(sale.shop.name, 40, 32, 315, 16)
      text(sale.number, 360, 32, 195, 15, true)
      text('DEMO RECEIPT   /   SIMULATED PAYMENTS   /   AMOUNTS IN INR', 40, 60, 440, 9, false, grey)
      text(`Page ${page}`, 470, 60, 85, 9, true, grey)
      text('For local testing only. No payment was processed. This is not a tax invoice.', 40, 804, 515, 9, false, grey)
      y = 82
      line()
    }
    function space(height) { if (y + height > 786) header() }
    // Fontsource uses separate Latin and Devanagari subsets. Keep mixed customer
    // names, product names and reasons editable as text in the downloaded PDF.
    function paragraph(value, width = 515) {
      const parts = String(value).replace(/\s+/g, ' ').match(/[\u0900-\u097f\u200c\u200d\u20b9]+|[^\u0900-\u097f\u200c\u200d\u20b9]+/gu) || ['']
      space(20)
      pdf.fillColor(ink).fontSize(10)
      parts.forEach((part, i) => {
        pdf.font(/[\u0900-\u097f\u20b9]/u.test(part) ? 'Hindi' : 'Latin')
        pdf.text(part, i ? undefined : 40, i ? undefined : y, { width, continued: i < parts.length - 1 })
      })
      y = Math.max(pdf.y + 3, y + 17)
    }
    function amount(label, value, emphatic = false) {
      space(24)
      text(label, 245, y, 165, emphatic ? 12 : 10, false, emphatic ? ink : grey)
      text(value, 410, y, 145, emphatic ? 12 : 10, true)
      y += emphatic ? 24 : 18
    }

    header()
    text(timestamp(sale.confirmedAt), 40, y, 330)
    text(sale.status, 370, y, 185, 10, true)
    y += 20
    paragraph(`Customer   ${sale.customerName || 'Walk-in'}`)
    paragraph(`Supply   ${sale.shop.state} to ${sale.supplyState}`)
    y += 10
    line()
    text('PRODUCT / QUANTITY / PRICE', 40, y, 300, 9, false, grey)
    text('GST', 325, y, 96, 9, true, grey)
    text('LINE TOTAL', 425, y, 130, 9, true, grey)
    y += 22
    for (const item of sale.items) {
      space(145)
      const start = y
      paragraph(`${item.lineNumber}. ${item.productName}`, 282)
      text(item.tax, 325, start, 96, 10, true)
      text(item.total, 425, start, 130, 10, true)
      paragraph(`${item.quantity} ${item.unitCode}   /   ${item.baseUnitPrice} per ${item.baseUnitCode}   /   HSN ${item.hsnCode}   /   GST ${item.gstRate}% ${item.taxInclusive ? 'included' : 'extra'}`)
      y += 5
      line()
    }
    space(195)
    amount('Taxable value', sale.taxable)
    if (sale.supplyStateCode === sale.shop.stateCode) {
      amount('CGST', sale.cgst)
      amount('SGST', sale.sgst)
    } else amount('IGST', sale.igst)
    amount('Total GST', sale.tax)
    amount('Original total', sale.total, true)
    amount('Collected', sale.collected ?? sale.payment.amount)
    amount('Balance', sale.due ?? sale.payment.balance)
    amount('Payment refunded', sale.refundedPayment ?? sale.refunded)
    amount('Net sale', sale.net, true)
    for (const payment of sale.payments || []) {
      space(70)
      paragraph(`${timestamp(payment.recordedAt)}    ${payment.method.toUpperCase()}    ${payment.amount}    ${payment.reference || ''}`)
    }
    for (const event of sale.reversals) {
      space(160)
      line()
      paragraph(`${event.kind === 'cancel' ? 'Cancellation' : 'Return'} #${event.revision}    ${timestamp(event.recordedAt)}    Reversal ${event.total} (GST ${event.tax})`)
      paragraph(`Balance reduction ${event.balanceReduction ?? '0.00'}    Payment refund ${event.paymentRefund ?? event.total}`)
      paragraph(`Reason    ${event.reason}`)
      for (const item of event.items) {
        space(110)
        paragraph(`Line ${item.lineNumber}    ${item.productName}    ${item.quantity} ${item.unitCode}    ${item.restock ? 'Restocked' : 'Kept out of stock'}    ${item.total}`)
      }
      y += 6
    }
    pdf.end()
  })
}
