let orders = [];
const masterDataReady = AdminApi.getMasterData().catch((error) => {
    console.warn('Unable to load current book labels for vouchers.', error);
});

function addReceiptLine(container, label, value, className = '') {
    const line = document.createElement('div');
    line.className = `customer-voucher-row ${className}`.trim();
    const key = document.createElement('span');
    key.textContent = label;
    const text = document.createElement('strong');
    text.textContent = value || '—';
    line.append(key, text);
    container.append(line);
    return line;
}

function parseReceiptDate(value) {
    const text = String(value || '').trim();
    if (!text) return null;

    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (isoDateOnly) return new Date(`${text}T00:00:00+06:30`);

    const displayDate = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i.exec(text);
    if (displayDate) {
        let hour = Number(displayDate[4] || 0);
        if (displayDate[7]?.toUpperCase() === 'PM' && hour < 12) hour += 12;
        if (displayDate[7]?.toUpperCase() === 'AM' && hour === 12) hour = 0;
        const dateText = `${displayDate[3]}-${displayDate[2].padStart(2, '0')}-${displayDate[1].padStart(2, '0')}`;
        return new Date(`${dateText}T${String(hour).padStart(2, '0')}:${displayDate[5] || '00'}:${displayDate[6] || '00'}+06:30`);
    }

    const parsed = new Date(text.includes('T') ? text : text.replace(' ', 'T'));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatReceiptDate(value) {
    const date = parseReceiptDate(value);
    return date
        ? new Intl.DateTimeFormat('en-GB', {
            day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Yangon'
        }).format(date)
        : '';
}

function formatReceiptTime(value) {
    const text = String(value || '').trim();
    if (!/(?:T|\s)\d{1,2}:\d{2}/.test(text)) return '';
    const date = parseReceiptDate(text);
    return date
        ? new Intl.DateTimeFormat('en-US', {
            hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Yangon'
        }).format(date)
        : '';
}

function displayVoucher(order) {
    document.getElementById('receipt-voucher').textContent = String(order['Voucher No'] || '');
    const orderedDate = order['Ordered Date'] || order['Order Date'];
    const deliveredDate = order['Deliver Date'] || order['Delivered Date'];
    const completedDate = order['Confirm Date'] || order['Completed Date'];
    const dateRows = document.getElementById('receipt-dates');
    dateRows.replaceChildren();
    const orderedTime = formatReceiptTime(orderedDate);
    const orderedDateLabel = [
        formatReceiptDate(orderedDate),
        orderedTime ? `(${orderedTime})` : ''
    ].filter(Boolean).join(' ');
    addReceiptLine(dateRows, 'Ordered Date', orderedDateLabel);
    addReceiptLine(dateRows, 'Delivered Date', formatReceiptDate(deliveredDate) || 'မပို့ရသေး');
    addReceiptLine(dateRows, 'Completed Date', formatReceiptDate(completedDate) || 'မရောက်သေး');

    const info = document.getElementById('receipt-info');
    info.replaceChildren();
    const generalInfo = document.createElement('div');
    generalInfo.className = 'customer-voucher-general-info';
    info.append(generalInfo);
    const deliveryService = order['Delivery Service'] || order.Delivery;
    addReceiptLine(generalInfo, 'အမည်', order.Name);
    addReceiptLine(generalInfo, 'ဖုန်းနံပါတ် ၁', order['Phone 1'] || order.Phone);
    if (order['Phone 2']) addReceiptLine(generalInfo, 'ဖုန်းနံပါတ် ၂', order['Phone 2']);
    addReceiptLine(generalInfo, 'လိပ်စာ', order.Address);
    if (deliveryService === 'Car') {
        addReceiptLine(generalInfo, 'ကားဂိတ် / ကားအမည်', order['car inform'] || order.carInfo || order.carDetails || '');
    }

    AdminBooks.forEach((book) => {
        const quantityField = book.quantityHeader || `${book.id} Qty`;
        const amountField = book.amountHeader || `${book.id} Amount`;
        const quantity = Number(order[quantityField] || 0);
        if (quantity > 0) addReceiptLine(info, `${book.name} × ${quantity}`, formatKyats(order[amountField]));
    });

    const deliveryFee = Number(order['Delivery Fees'] || 0);
    const totalKg = Number(order['Total KG'] || 0);
    const bookTotal = Number(order.Total || 0);
    addReceiptLine(info, 'စာအုပ်ဖိုး စုစုပေါင်း', formatKyats(bookTotal), 'customer-voucher-book-total');
    addReceiptLine(info, 'ဝန်ဆောင်မှု', deliveryService === 'Car' ? 'ကားတင်ရန်' : 'Royal Delivery Service', 'customer-voucher-delivery-row');
    if (Number.isFinite(totalKg) && totalKg > 0) {
        addReceiptLine(info, 'စုစုပေါင်းအလေးချိန်', `${totalKg} kg`, 'customer-voucher-delivery-row');
    }
    if (deliveryService) {
        addReceiptLine(info, 'ပို့ဆောင်ခ', deliveryService === 'Car'
            ? 'ကားဂိတ်တွင် သီးခြားပေးချေရန်'
            : formatKyats(deliveryFee), 'customer-voucher-delivery-total');
    }
    if (deliveryService === 'Royal') {
        addReceiptLine(info, 'Royal Shipment Service Charge', order['Royal Shipment Service Charge']);
        addReceiptLine(info, 'Royal Shipment COD Amount', order['Royal Shipment COD Amount']);
    }
    addReceiptLine(info, 'စုစုပေါင်းကျသင့်ငွေ', formatKyats(bookTotal + deliveryFee), 'customer-voucher-grand-total');
    addReceiptLine(info, 'Cash Collection (COD)', formatKyats(order['Cash Collection']));
    if (order['Payment Method'] !== 'COD') {
        addReceiptLine(info, 'KBZ Pay သို့ လွှဲရန်', '09-258 554 839 - U Thiha Kyaw');
    }
    addReceiptLine(info, 'ငွေပေးချေမှု', order['Payment Method']);
    document.getElementById('receipt').hidden = false;
    document.getElementById('receipt').scrollIntoView({ behavior: 'smooth' });
}

document.getElementById('print-voucher').addEventListener('click', () => window.print());
attachReceiptActions({
    receiptId: 'receipt',
    shareButtonId: 'share-voucher',
    statusId: 'voucher-action-status'
});

async function openRequestedVoucher() {
    const voucher = new URLSearchParams(window.location.search).get('voucher');
    const status = document.getElementById('voucher-load-status');
    if (!voucher) {
        status.textContent = 'Order History မှ VOC ကို ရွေးပြီး ဖွင့်ပါ။';
        return;
    }
    status.textContent = 'ရွေးထားသော ဘောက်ချာကို ဖွင့်နေသည်…';
    try {
        const refreshed = await AdminApi.refreshOrders();
        orders = refreshed.data;
        const order = orders.find((item) => String(item['Voucher No'] || '').trim() === voucher.trim());
        if (!order) {
            status.textContent = `Voucher ${voucher} was not found.`;
            status.classList.add('error');
            return;
        }
        await masterDataReady;
        status.hidden = true;
        displayVoucher(order);
    } catch (error) {
        console.error('Unable to load the requested voucher.', error);
        status.textContent = 'Unable to load the selected voucher.';
        status.classList.add('error');
    }
}
openRequestedVoucher();
