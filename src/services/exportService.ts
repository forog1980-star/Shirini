import { CurrencyDisplay, Customer, Order, OrderStatus, Payment } from '../types/domain.ts';
import { formatJalaliDate } from '../lib/dates/jalali.ts';
import { rialsToDisplayDecimal, summarizeOrderPayments } from '../lib/finance/index.ts';

function escapeXml(value: string): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Generates an RTL Persian SpreadsheetML Excel (.xls) XML workbook string
 * compatible with Microsoft Excel and LibreOffice Calc without encoding issues.
 */
export function buildExcelXmlString(
  sheetName: string,
  headers: string[],
  rows: string[][]
): string {
  const safeSheetName = escapeXml((sheetName || 'گزارش').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  const headerCells = headers
    .map((h) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('');

  const dataRows = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const trimmed = String(cell ?? '').trim();
          const isNumeric = /^-?\d+(\.\d+)?$/.test(trimmed);
          const type = isNumeric ? 'Number' : 'String';
          return `<Cell><Data ss:Type="${type}">${escapeXml(trimmed)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#3D2417" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${safeSheetName}" ss:RightToLeft="1">
    <Table>
      <Row>${headerCells}</Row>
      ${dataRows}
    </Table>
  </Worksheet>
</Workbook>`;
}

/**
 * Exports a Persian RTL Excel (.xls SpreadsheetML XML) workbook.
 */
export function downloadExcelXml(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: string[][]
): void {
  const xml = buildExcelXmlString(sheetName, headers, rows);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildOrdersExcelDataset(params: {
  orders: Order[];
  customers: Customer[];
  payments: Payment[];
  currencyDisplay: CurrencyDisplay;
  statusLabels: Record<OrderStatus, string>;
}): { headers: string[]; rows: string[][] } {
  const { orders, customers, payments, currencyDisplay, statusLabels } = params;
  const unitLabel = currencyDisplay === CurrencyDisplay.TOMAN ? 'تومان' : 'ریال';
  const fmtAmt = (rials: string) => rialsToDisplayDecimal(rials, currencyDisplay).toFixed(0);

  const headers = [
    'شماره سفارش',
    'تاریخ ثبت (شمسی)',
    'تاریخ تحویل (شمسی)',
    'نام مشتری',
    'تلفن مشتری',
    'وضعیت',
    'اقلام سفارش',
    `تخفیف (${unitLabel})`,
    `هزینه ارسال (${unitLabel})`,
    `کمیسیون (${unitLabel})`,
    `مبلغ کل (${unitLabel})`,
    `وصولی خالص (${unitLabel})`,
    `مانده (${unitLabel})`,
    'یادداشت',
  ];

  const rows = orders.map((o) => {
    const cust = customers.find((c) => c.id === o.customerId);
    const paySum = summarizeOrderPayments(
      o.totalAmountRials,
      payments.filter((p) => p.orderId === o.id)
    );
    const itemsText = o.items.map((it) => `${it.productName} (×${it.quantity})`).join(' | ');
    return [
      o.orderNumber,
      formatJalaliDate(o.orderDate),
      formatJalaliDate(o.deliveryDate),
      cust?.name ?? '—',
      cust?.phone ?? '',
      statusLabels[o.status] ?? o.status,
      itemsText,
      fmtAmt(o.discountRials),
      fmtAmt(o.deliveryFeeRials),
      fmtAmt(o.commissionRials),
      fmtAmt(o.totalAmountRials),
      fmtAmt(paySum.netCollectedRials),
      fmtAmt(paySum.remainingBalanceRials),
      o.notes || '',
    ];
  });

  return { headers, rows };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
