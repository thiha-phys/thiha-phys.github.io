const listElement = document.getElementById('order-list');
const statusElement = document.getElementById('history-status');
const ORDER_EXPORT_COLUMNS = [
    'Voucher No', 'Name', 'Address', 'Phone 2', 'Phone 1', 'Ordered Date', 'Deliver Date',
    'Special Qty', 'Special Amount', 'Practice Qty', 'Practice Amount', 'OQ Qty', 'OQ Amount',
    'Solution Qty', 'Solution Amount', 'G11 Handbook Qty', 'G11 Handbook Amount',
    'G11 Objective Qty', 'G11 Objective Amount', 'G10 Handbook Qty', 'G10 Handbook Amount',
    'Total', 'Received', 'KPay Account', 'Pay Date', 'Payment Method', 'Delivery Service',
    'Delivery Fees', 'Total KG', 'Cash Collection', 'Facebook Name', 'Facebook Link',
    'car inform', 'Royal Voucher', 'Royal Shipment Service Charge',
    'Royal Shipment Weight', 'Royal Statement COD Charge',
    'Royal Statement Paid Charge', 'Royal Statement Paid Date',
    'Complete', 'Delivery Status', 'Confirm Date'
];
let orderItems = [];
let allOrders = [];
let visibleOrders = [];
const requestedMode = new URLSearchParams(window.location.search).get('mode');
let activeMode = ['undelivered', 'unpaid'].includes(requestedMode) ? requestedMode : 'search';

function orderDateIso(order) {
    const value = order['Order Date'] || order['Ordered Date'] || order.orderDate || order.created_at || '';
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value).trim());
    if (match) return match[1];
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

function orderAmount(value) {
    const amount = Number(String(value ?? '0').replaceAll(',', ''));
    return Number.isFinite(amount) ? amount : 0;
}

function orderDeliveryFee(order) {
    return orderAmount(order['Delivery Fees']);
}

function orderTotalWithDelivery(order) {
    return orderAmount(order.Total) + orderDeliveryFee(order);
}

function orderReceivedWithDelivery(order) {
    const received = orderAmount(order['Received'] ?? order['Amount Received']);
    return received > 0 ? received + orderDeliveryFee(order) : 0;
}

function orderReceivedForSummary(order) {
    if (String(order['Payment Method'] || '').trim().toLocaleLowerCase() === 'cod') {
        return orderAmount(order['Royal Statement COD Charge']);
    }
    if (Object.prototype.hasOwnProperty.call(order, 'Received Amount Entered')) {
        return orderAmount(order['Received Amount Entered']);
    }
    return orderReceivedWithDelivery(order);
}

function parseHistoryDate(value) {
    const text = String(value || '').trim();
    if (!text) return null;

    const displayDate = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?)\s*(AM|PM)?)?$/i.exec(text);
    if (displayDate) {
        let time = displayDate[4] || '00:00';
        if (displayDate[5]) {
            const [hourText, minuteText] = time.split(':');
            let hour = Number(hourText);
            if (displayDate[5].toUpperCase() === 'PM' && hour < 12) hour += 12;
            if (displayDate[5].toUpperCase() === 'AM' && hour === 12) hour = 0;
            time = `${String(hour).padStart(2, '0')}:${minuteText}`;
        }
        return new Date(`${displayDate[3]}-${displayDate[2].padStart(2, '0')}-${displayDate[1].padStart(2, '0')}T${time}+06:30`);
    }

    const isoDateOnly = /^(\d{4}-\d{2}-\d{2})$/.exec(text);
    if (isoDateOnly) return new Date(`${text}T00:00:00+06:30`);

    const localIso = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/i.exec(text);
    if (localIso) return new Date(`${localIso[1]}T${localIso[2]}${localIso[3] || '+06:30'}`);

    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatOrderDateEnglish(value, includeTime = false) {
    const date = parseHistoryDate(value);
    if (!date) return String(value || '—');
    const formattedDate = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Yangon'
    }).format(date);
    const hasTime = /(?:T|\s)\d{1,2}:\d{2}/.test(String(value || ''));
    if (!includeTime || !hasTime) return formattedDate;
    const formattedTime = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Yangon'
    }).format(date);
    return `${formattedDate} (${formattedTime})`;
}

function formatHistoryCacheTime(updatedAt) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(new Date(updatedAt))
        .reduce((values, part) => {
            values[part.type] = part.value;
            return values;
        }, {});
    return `Loaded · ${parts.day} ${parts.month} ${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
}

function renderDetailLine(label, value, className = '') {
    return `<div class="order-detail-line${className ? ` ${className}` : ''}"><span>${escapeText(label)}</span><strong>${escapeText(value || '—')}</strong></div>`;
}

function renderPhoneLink(phone) {
    const text = String(phone || '').trim();
    if (!text) return '—';

    const dialNumber = text
        .replace(/[၀-၉]/g, (digit) => String(digit.charCodeAt(0) - '၀'.charCodeAt(0)))
        .replace(/[^\d+]/g, '')
        .replace(/(?!^)\+/g, '');
    return dialNumber
        ? `<a class="order-phone-link" href="tel:${escapeText(dialNumber)}">${escapeText(text)}</a>`
        : escapeText(text);
}

function paymentMethodLabel(value) {
    const method = String(value || '').trim().toLocaleLowerCase();
    if (method === 'cod') return 'COD';
    if (method === 'kbz pay' || method === 'kpay') return 'KPay';
    return '';
}

function renderOrderDetails(order) {
    const deliveryService = order['Delivery Service'] || order.Delivery;
    const carInfo = order['car inform'];
    const deliveryFee = orderDeliveryFee(order);
    const totalWeight = Number(order['Total KG'] || 0);
    const royalShipmentWeight = order['Royal Shipment Weight'];
    const royalVocNo = String(order['Royal VOC No'] || '').trim() ||
        String(order['Royal Voucher'] || '').trim() || '-';
    const deliveredDate = order['Delivered Date'] || order['Deliver Date'];
    const completedDate = order['Confirm Date'] || order['Completed Date'];
    const paymentMethod = String(order['Payment Method'] || '').trim();
    const normalizedPaymentMethod = paymentMethod.toLocaleLowerCase();
    const payDate = order['Pay Date'] || order['pay date'];
    const paymentReceived = String(order['Received'] || order['Amount Received'] || '').trim();
    const paymentIsSettled = Boolean(payDate) || /^yes$/i.test(paymentReceived) || orderAmount(paymentReceived) > 0;
    const statementPaidDate = order['Royal Statement Paid Date'];
    const formatMoneyOrDash = (value) => value == null || value === '' ? '-' : formatKyats(value);
    const itemRows = orderItems.map(([quantityField, amountField, bookName]) => {
        const quantity = Number(order[quantityField] || 0);
        if (quantity <= 0) return '';
        return renderDetailLine(
            `${bookName} × ${quantity}`,
            formatKyats(order[amountField])
        );
    }).filter(Boolean);
    const itemTotal = orderItems.reduce((total, [quantityField, amountField]) =>
        Number(order[quantityField] || 0) > 0
            ? total + orderAmount(order[amountField])
            : total, 0);
    const itemDetails = itemRows.length
        ? `${itemRows.join('')}${renderDetailLine('ပေါင်း', formatKyats(itemTotal), 'order-detail-line--total')}`
        : '';

    const extraDetails = [
        ['Facebook Account Name', order['Facebook Account Name']]
    ].filter(([, value]) => value);
    const paymentDetails = [
        ['ငွေပေးချေမှု', paymentMethod],
        ...(normalizedPaymentMethod === 'kbz pay' ? [
            ['Account', paymentIsSettled ? (order['KPay Account'] || '-') : '-'],
            ['Pay Date', payDate ? formatOrderDateEnglish(payDate) : 'မရှင်းရသေး']
        ] : []),
        ...(normalizedPaymentMethod === 'cod' ? [
            ['Royal Statement COD Charge', statementPaidDate ? formatMoneyOrDash(order['Royal Statement COD Charge']) : '-'],
            ['Royal Statement Paid Charge', statementPaidDate ? formatMoneyOrDash(order['Royal Statement Paid Charge']) : '-'],
            ['Royal Statement Paid Date', statementPaidDate ? formatOrderDateEnglish(statementPaidDate) : 'မရှင်းရသေး']
        ] : []),
        ...(normalizedPaymentMethod === 'cash' ? [
            ['Paid Date', payDate ? formatOrderDateEnglish(payDate) : 'မရှင်းရသေး']
        ] : []),
        ['ငွေကောက်', order['Cash Collection'] == null || order['Cash Collection'] === ''
            ? ''
            : formatKyats(order['Cash Collection'])]
    ].filter(([, value]) => value !== '');
    const deliveryDetails = [
        ['Delivery', deliveryService],
        ...(deliveryService === 'Royal' ? [[
            'Royal VOC No', royalVocNo
        ]] : []),
        ...(deliveryService === 'Car' && carInfo ? [['ကားဂိတ် / ကားအမည်', carInfo]] : []),
        ...(Number.isFinite(totalWeight) && totalWeight > 0
            ? [['Weight', `${totalWeight.toFixed(1)} kg`]]
            : []),
        ...(deliveryService === 'Royal' ? [
            ['Royal Shipment Weight', royalShipmentWeight == null || royalShipmentWeight === ''
                ? '-'
                : `${Number(royalShipmentWeight).toFixed(1)} kg`],
            ['Royal Shipment Service Charge', order['Royal Shipment Service Charge'] == null || order['Royal Shipment Service Charge'] === '' ? '' : formatKyats(order['Royal Shipment Service Charge'])]
        ] : []),
        ['ပို့ခ', formatKyats(deliveryFee)]
    ].filter(([, value]) => value);

    return `<div class="order-details">
        <div class="order-details-section">
            <h4>စာအုပ်အသေးစိတ်</h4>
            <div class="order-detail-list">${itemDetails || renderDetailLine('စာအုပ်စာရင်း', 'မရှိပါ')}</div>
        </div>
        <div class="order-details-section">
            <h4>မှာယူမှုအသေးစိတ်</h4>
            <div class="order-detail-list">
                ${renderDetailLine('Ordered Date', formatOrderDateEnglish(order['Ordered Date'] || order['Order Date'], true))}
                ${renderDetailLine('Delivered Date', deliveredDate ? formatOrderDateEnglish(deliveredDate) : 'မပို့ရသေး')}
                ${renderDetailLine('Completed Date', completedDate ? formatOrderDateEnglish(completedDate) : 'မရောက်သေး')}
                ${extraDetails.map(([label, value]) => renderDetailLine(label, value)).join('')}
            </div>
        </div>
        <div class="order-details-section">
            <h4>ပေးချေမှု</h4>
            <div class="order-detail-list">
                ${paymentDetails.map(([label, value]) => renderDetailLine(label, value)).join('')}
            </div>
        </div>
        <div class="order-details-section">
            <h4>ပို့ဆောင်မှု</h4>
            <div class="order-detail-list">
                ${deliveryDetails.map(([label, value]) => renderDetailLine(label, value)).join('')}
            </div>
        </div>
    </div>`;
}

function renderOrders() {
    const query = document.getElementById('search').value;
    const from = document.getElementById('date-from').value;
    const to = document.getElementById('date-to').value;
    const matches = allOrders.filter((order) => {
        const date = orderDateIso(order);
        const total = orderTotalWithDelivery(order);
        const received = orderReceivedWithDelivery(order);
        if (activeMode === 'search') return orderMatches(order, query);
        if (activeMode === 'date') {
            return Boolean(date) && (!from || date >= from) && (!to || date <= to);
        }
        if (activeMode === 'undelivered') return order.status === 'pending';
        return received < total;
    }).sort((a, b) => String(b['Order Date'] || '').localeCompare(String(a['Order Date'] || '')));

    visibleOrders = matches;
    listElement.replaceChildren();
    if (!matches.length) {
        listElement.innerHTML = '<div class="empty-state">ကိုက်ညီသော အမှာစာ မတွေ့ပါ။</div>';
        statusElement.textContent = '0 orders shown';
        return;
    }
    matches.forEach((order) => {
        const card = document.createElement('details');
        card.className = 'order-card';
        const deliveryStatus = order.Complete === 'Yes' || order.status === 'complete' || order.status === 'received'
            ? 'complete'
            : order.status === 'delivered'
                ? 'delivered'
                : 'pending';
        const paid = orderReceivedWithDelivery(order) >= orderTotalWithDelivery(order);
        const receivedForSummary = orderReceivedForSummary(order);
        const paymentMethod = paymentMethodLabel(order['Payment Method']);
        card.innerHTML = `
            <summary class="order-card-summary">
                <span class="order-card-heading">
                    <strong>${escapeText(order['Voucher No'])}</strong>
                    <span class="order-card-statuses">
                        <span class="badge ${deliveryStatus === 'pending' ? 'warning' : 'good'}">${deliveryStatus}</span>
                        <span class="badge ${paid ? 'good' : 'warning'}">${paid ? 'ငွေရှင်းပြီး' : 'ငွေမရှင်းရသေး'}</span>
                        ${paymentMethod ? `<span class="badge payment-method">${escapeText(paymentMethod)}</span>` : ''}
                    </span>
                </span>
                <span class="order-card-divider"></span>
                <span class="order-card-info order-card-date-spacer" aria-hidden="true"></span>
                <span class="order-card-info order-customer">${escapeText(order.Name || '—')} · ${renderPhoneLink(order.Phone)} · ${escapeText(order.Address || '—')}</span>
                <span class="order-card-totals">
                    <span>စုစုပေါင်း <strong>${formatKyats(orderTotalWithDelivery(order))}</strong></span>
                    <span>လက်ခံရရှိ <strong>${formatKyats(receivedForSummary)}</strong></span>
                </span>
                <span class="order-card-expand"><span>အသေးစိတ်ကြည့်ရန်</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></span>
            </summary>
            ${renderOrderDetails(order)}`;
        const editLink = document.createElement('a');
        editLink.className = 'order-edit-button';
        editLink.href = `chnagerequest.html?voucher=${encodeURIComponent(String(order['Voucher No'] || ''))}`;
        editLink.innerHTML = '<i class="fa-solid fa-pen-to-square" aria-hidden="true"></i><span>Edit</span>';
        const voucherLink = document.createElement('a');
        voucherLink.className = 'order-voucher-button';
        voucherLink.href = `createvoucher.html?voucher=${encodeURIComponent(String(order['Voucher No'] || ''))}`;
        voucherLink.innerHTML = '<i class="fa-solid fa-receipt" aria-hidden="true"></i><span>VOC</span>';
        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'order-delete-button';
        deleteButton.innerHTML = '<i class="fa-solid fa-trash" aria-hidden="true"></i>';
        deleteButton.setAttribute('aria-label', `Delete order ${order['Voucher No']}`);
        deleteButton.title = 'Delete order';
        deleteButton.addEventListener('click', async () => {
            const voucher = String(order['Voucher No'] || '');
            if (!window.confirm(`${voucher} အမှာစာကို အပြီးဖျက်မှာ သေချာပါသလား။ ဒီလုပ်ဆောင်ချက်ကို ပြန်ပြင်၍မရပါ။`)) return;
            deleteButton.disabled = true;
            try {
                await AdminApi.deleteOrder(voucher);
                const refreshed = await AdminApi.refreshOrders();
                allOrders = refreshed.data;
                renderOrders();
            } catch (error) {
                deleteButton.disabled = false;
                window.alert(error.message || 'အမှာစာကို ဖျက်၍မရပါ။');
            }
        });
        const details = card.querySelector('.order-details');
        const amountReceived = orderReceivedWithDelivery(order);
        const payDate = String(order['Pay Date'] || order['pay date'] || '').trim();
        const kpayAccount = String(order['KPay Account'] || order['Kpay acc'] || order['Kpay account'] || '').trim();
        const orderTotal = orderTotalWithDelivery(order);
        if (order.hasCustomerAccount && !order.paymentNoticeSent && orderTotal > 0 && amountReceived >= orderTotal && payDate && kpayAccount) {
            const noticeButton = document.createElement('button');
            noticeButton.type = 'button';
            noticeButton.className = 'payment-notice-button';
            noticeButton.innerHTML = '<i class="fa-solid fa-paper-plane" aria-hidden="true"></i><span>ငွေလက်ခံရရှိပါပြီ</span>';
            const noticeStatus = document.createElement('span');
            noticeStatus.className = 'payment-notice-status';
            noticeStatus.setAttribute('role', 'status');
            noticeButton.addEventListener('click', async () => {
                noticeButton.disabled = true;
                noticeStatus.textContent = 'Customer ထံ စာပို့နေသည်…';
                try {
                    const result = await AdminApi.sendOrderPaymentNotice(order['Voucher No']);
                    noticeButton.remove();
                    noticeStatus.textContent = result.alreadySent ? 'တူညီသောအကြောင်းကြားစာ ပို့ပြီးသားဖြစ်သည်။' : 'Customer Discussion ထဲသို့ ပို့ပြီးပါပြီ။';
                } catch (error) {
                    noticeButton.disabled = false;
                    noticeStatus.textContent = error.message || 'Customer ထံ စာမပို့နိုင်ပါ။';
                    noticeStatus.classList.add('is-error');
                }
            });
            details.append(noticeButton, noticeStatus);
        }
        const actions = document.createElement('div');
        actions.className = 'order-card-actions';
        actions.append(editLink, voucherLink, deleteButton);
        details.append(actions);
        listElement.append(card);
    });
    statusElement.textContent = `${matches.length.toLocaleString('en-US')} orders shown`;
}

function exportOrdersToExcel() {
    const from = document.getElementById('export-date-from').value;
    const to = document.getElementById('export-date-to').value;
    if (!from || !to || from > to) return;
    const exportRows = allOrders.filter((order) => {
        const date = orderDateIso(order);
        return date && date >= from && date <= to;
    });
    if (!exportRows.length) {
        statusElement.textContent = 'ရွေးထားသော ရက်စွဲအတွင်း order မရှိပါ။';
        return;
    }
    const columns = ORDER_EXPORT_COLUMNS;
    const valueForColumn = (order, column) => column === 'Delivery Status' ? order.status : order[column];
    const escapeCell = (value) => {
        const text = value == null
            ? ''
            : typeof value === 'object'
                ? JSON.stringify(value)
                : String(value);
        const safeText = /^[=+@\-]/.test(text) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
    };
    const csv = [columns, ...exportRows.map((order) => columns.map((column) => valueForColumn(order, column)))]
        .map((row) => row.map(escapeCell).join(','))
        .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `orders-${from}-to-${to}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setMode(mode) {
    activeMode = mode;
    document.querySelectorAll('.history-mode').forEach((button) => {
        const isActive = button.dataset.mode === mode;
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
    });
    document.getElementById('search-tools').hidden = mode !== 'search';
    document.getElementById('date-tools').hidden = mode !== 'date';
    document.getElementById('mode-description').textContent = {
        search: 'Search by voucher number, name, or phone number.',
        date: 'Choose a start and end date to view orders in that period.',
        undelivered: 'မပို့ရသေးသော အမှာစာများကို ပြသနေသည်။',
        unpaid: 'Showing orders that have not been paid in full.'
    }[mode];
    renderOrders();
}

async function loadOrders() {
    try {
        try {
            await AdminApi.getMasterData();
        } catch (error) {
            console.warn('Unable to load current book labels for order history.', error);
        }
        orderItems = AdminBooks.map((book) => [
            book.quantityHeader || `${book.id} Qty`,
            book.amountHeader || `${book.id} Amount`,
            book.name
        ]);
        const cached = await AdminApi.refreshOrders();
        allOrders = cached.data;
        document.getElementById('export-data-note').textContent = allOrders.length
            ? `${allOrders.length.toLocaleString('en-US')} orders available. Choose a date range to export.`
            : 'Database ထဲတွင် order မရှိသေးပါ။ Order ရှိလာလျှင် ရက်စွဲရွေးပြီး export လုပ်နိုင်ပါသည်။';
        updateExportDateRange();
        document.getElementById('history-cache-status').textContent =
            formatHistoryCacheTime(cached.updatedAt);
        renderOrders();
    } catch (error) {
        console.error('Unable to read cached order history.', error);
        document.getElementById('export-data-note').textContent = 'Order data ကို database မှ မရယူနိုင်သေးပါ။ ချိတ်ဆက်မှုအဆင်ပြေပြီး order များ load ဖြစ်မှ export လုပ်နိုင်ပါမည်။';
        statusElement.textContent = 'Unable to load orders from the database.';
        statusElement.classList.add('error');
    }
}

['search', 'date-from', 'date-to'].forEach((id) =>
    document.getElementById(id).addEventListener('input', renderOrders)
);
document.querySelectorAll('.history-mode').forEach((button) =>
    button.addEventListener('click', () => setMode(button.dataset.mode))
);
const exportDatePanel = document.getElementById('export-date-panel');
const exportFrom = document.getElementById('export-date-from');
const exportTo = document.getElementById('export-date-to');
const downloadOrdersButton = document.getElementById('download-orders');

function updateExportDateRange() {
    const rangeIsValid = Boolean(exportFrom.value && exportTo.value && exportFrom.value <= exportTo.value);
    const matchingCount = rangeIsValid
        ? allOrders.filter((order) => {
            const date = orderDateIso(order);
            return date && date >= exportFrom.value && date <= exportTo.value;
        }).length
        : 0;
    downloadOrdersButton.disabled = !matchingCount;
    const note = document.getElementById('export-data-note');
    if (!allOrders.length) {
        note.textContent = 'Database ထဲတွင် order မရှိသေးပါ။ Order ရှိလာလျှင် ရက်စွဲရွေးပြီး export လုပ်နိုင်ပါသည်။';
    } else if (!rangeIsValid) {
        note.textContent = `${allOrders.length.toLocaleString('en-US')} orders ရှိသည်။ စတင်ရက်နှင့် နောက်ဆုံးရက်ကို ရွေးပါ။`;
    } else if (!matchingCount) {
        note.textContent = 'ရွေးထားသော ရက်စွဲအပိုင်းအခြားတွင် order မရှိပါ။ ရက်စွဲကို ပြန်ရွေးပါ။';
    } else {
        note.textContent = `${matchingCount.toLocaleString('en-US')} orders ကို CSV ဖိုင်အဖြစ် ထုတ်ရန် အသင့်ဖြစ်ပါပြီ။ Excel ဖြင့် ဖွင့်နိုင်ပါသည်။`;
    }
}

document.getElementById('export-orders').addEventListener('click', () => {
    const opening = exportDatePanel.hidden;
    exportDatePanel.hidden = !opening;
    if (opening && allOrders.length && !exportFrom.value && !exportTo.value) {
        const dates = allOrders.map(orderDateIso).filter(Boolean).sort();
        exportFrom.value = dates[0] || '';
        exportTo.value = dates[dates.length - 1] || '';
    }
    if (opening) updateExportDateRange();
});
document.getElementById('cancel-export').addEventListener('click', () => {
    exportDatePanel.hidden = true;
});
[exportFrom, exportTo].forEach((input) => {
    input.addEventListener('input', updateExportDateRange);
    input.addEventListener('change', updateExportDateRange);
});
downloadOrdersButton.addEventListener('click', exportOrdersToExcel);
setMode(activeMode);
loadOrders();
