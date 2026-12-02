const fieldGroups = [
    {
        title: 'Customer Information',
        fields: ['Name', 'Phone', 'Phone 2', 'Address', 'Order Date']
    },
    {
        title: 'Books and Amounts',
        fields: [
            'Special Qty', 'Special Amount', 'Practice Qty', 'Practice Amount',
            'Old Questions Qty', 'Old Questions Amount', 'Solution Qty', 'Solution Amount',
            'Grade 11 Handbook Qty', 'Grade 11 Handbook Amount',
            'Grade 11 Objective Qty', 'Grade 11 Objective Amount',
            'Grade 10 Handbook Qty', 'Grade 10 Handbook Amount', 'Total'
        ]
    },
    {
        title: 'Payment and Delivery Status',
        fields: [
            'Delivery', 'Delivered Date', 'car inform',
            'Royal VOC No', 'Royal Shipment Weight', 'Royal Shipment Service Charge',
            'Payment Method', 'KPay Account', 'Amount Received', 'Pay Date',
            'Royal Statement COD Charge', 'Royal Statement Paid Charge', 'Royal Statement Paid Date'
        ]
    },
    {
        title: 'Social Media Information',
        fields: ['Facebook Account Name', 'Facebook Link']
    }
];
let selectedOrder = null;

function dateInputValue(value) {
    const text = String(value || '').trim();
    const isoDate = text.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoDate) return isoDate[1];
    const slashDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const dottedDate = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (!slashDate && !dottedDate) return '';
    const [, first, second, year] = slashDate || dottedDate;
    const month = dottedDate ? second : first;
    const day = dottedDate ? first : second;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    return date.getUTCFullYear() === Number(year) &&
        date.getUTCMonth() === Number(month) - 1 &&
        date.getUTCDate() === Number(day)
        ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
        : '';
}

function setActiveEditTab(index, focus = false) {
    const tabs = [...document.querySelectorAll('#edit-tabs [role="tab"]')];
    const panels = [...document.querySelectorAll('#edit-fields [role="tabpanel"]')];
    tabs.forEach((tab, tabIndex) => {
        const active = tabIndex === index;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        if (active && focus) tab.focus();
    });
    panels.forEach((panel, panelIndex) => { panel.hidden = panelIndex !== index; });
}

function paymentReceivedStatus() {
    const form = document.getElementById('edit-form');
    const total = Number(String(form.elements.namedItem('Total')?.value || '0').replaceAll(',', ''));
    const payment = form.querySelector('input[name="Payment Method"]:checked')?.value;
    const receivedField = payment === 'COD' ? 'Royal Statement Paid Charge' : 'Amount Received';
    const amountReceived = Number(String(form.elements.namedItem(receivedField)?.value || '0').replaceAll(',', ''));
    const deliveryFee = Number(String(selectedOrder?.['Delivery Fees'] || '0').replaceAll(',', ''));
    const payableAmount = payment === 'COD' ? total : total + deliveryFee;
    const label = document.getElementById('payment-status-label');
    if (label) {
        label.textContent = payment === 'COD'
            ? 'Total နှင့် Royal Statement Paid Charge အရ ငွေလက်ခံမှု'
            : 'Total + Delivery Fees နှင့် Received အရ ငွေလက်ခံမှု';
    }
    const result = document.getElementById('payment-status-preview');
    if (!result) return;
    const paid = Number.isFinite(payableAmount) && Number.isFinite(amountReceived) &&
        Number.isFinite(deliveryFee) && payableAmount <= amountReceived;
    result.textContent = paid ? 'ငွေလက်ခံရရှိပြီး' : 'ငွေမရှင်းရသေး';
    result.classList.toggle('is-paid', paid);
    result.classList.toggle('is-unpaid', !paid);
}

function openOrder(order, { scroll = true } = {}) {
    selectedOrder = order;
    let codPaymentRadio = null;
    let kbzPaymentRadio = null;
    let carDeliveryRadio = null;
    let royalDeliveryRadio = null;
    const conditionalFields = {};
    const syncConditionalFields = () => {
        const isCar = Boolean(carDeliveryRadio?.checked);
        const isRoyal = Boolean(royalDeliveryRadio?.checked);
        const isKbz = Boolean(kbzPaymentRadio?.checked);
        const isCod = Boolean(codPaymentRadio?.checked);
        ['car inform'].forEach((field) => {
            if (conditionalFields[field]) conditionalFields[field].hidden = !isCar;
        });
        ['Royal VOC No', 'Royal Shipment Weight', 'Royal Shipment Service Charge'].forEach((field) => {
            if (conditionalFields[field]) conditionalFields[field].hidden = !isRoyal;
        });
        ['Amount Received', 'KPay Account', 'Pay Date'].forEach((field) => {
            if (conditionalFields[field]) conditionalFields[field].hidden = !isKbz;
        });
        ['Royal Statement COD Charge', 'Royal Statement Paid Charge', 'Royal Statement Paid Date'].forEach((field) => {
            if (conditionalFields[field]) conditionalFields[field].hidden = !(isRoyal && isCod);
        });
    };
    const syncPaymentForDelivery = () => {
        const isCarDelivery = Boolean(carDeliveryRadio?.checked);
        if (!codPaymentRadio) return;
        codPaymentRadio.disabled = isCarDelivery;
        if (isCarDelivery && codPaymentRadio.checked && kbzPaymentRadio) kbzPaymentRadio.checked = true;
        syncConditionalFields();
        paymentReceivedStatus();
    };
    document.getElementById('edit-panel').hidden = false;
    const container = document.getElementById('edit-fields');
    const tabsContainer = document.getElementById('edit-tabs');
    container.replaceChildren();
    tabsContainer.replaceChildren();
    fieldGroups.forEach((group, groupIndex) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.id = `edit-tab-${groupIndex}`;
        tab.className = 'edit-tab';
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', `edit-panel-${groupIndex}`);
        tab.setAttribute('aria-selected', 'false');
        tab.tabIndex = -1;
        tab.innerHTML = `<span class="edit-tab-number">0${groupIndex + 1}</span><span>${escapeText(group.title)}</span>`;
        tab.addEventListener('click', () => setActiveEditTab(groupIndex));
        tab.addEventListener('keydown', (event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? fieldGroups.length - 1 :
                (groupIndex + (event.key === 'ArrowRight' ? 1 : -1) + fieldGroups.length) % fieldGroups.length;
            setActiveEditTab(next, true);
        });
        tabsContainer.append(tab);

        const section = document.createElement('section');
        section.className = 'edit-group';
        if (group.title === 'Payment and Delivery Status') section.classList.add('edit-group--status');
        section.id = `edit-panel-${groupIndex}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', tab.id);
        const heading = document.createElement('h3');
        heading.textContent = group.title;
        const grid = document.createElement('div');
        grid.className = `edit-grid${group.title === 'Books and Amounts' ? ' edit-grid--books' : ''}`;
        const isDeliveryPaymentGroup = group.title === 'Payment and Delivery Status';
        let deliveryGrid = grid;
        let paymentGrid = grid;
        let paymentCard = null;
        if (isDeliveryPaymentGroup) {
            const statusCards = document.createElement('div');
            statusCards.className = 'edit-status-cards';
            const makeStatusCard = (title, originalValue, originalLabel) => {
                const card = document.createElement('section');
                card.className = 'edit-status-card';
                const cardHeader = document.createElement('div');
                cardHeader.className = 'edit-status-card-header';
                const cardTitle = document.createElement('h4');
                cardTitle.textContent = title;
                const original = document.createElement('span');
                original.className = 'edit-status-origin';
                original.textContent = `${originalLabel}: ${originalValue || '-'}`;
                cardHeader.append(cardTitle, original);
                const cardGrid = document.createElement('div');
                cardGrid.className = 'edit-grid';
                card.append(cardHeader, cardGrid);
                statusCards.append(card);
                return { card, grid: cardGrid };
            };
            const originalDelivery = String(order['Original Delivery Service'] || orderField(order, 'Delivery')).trim() || 'Royal';
            const originalPayment = String(order['Original Payment Method'] || orderField(order, 'Payment Method')).trim() || 'KBZ Pay';
            const delivery = makeStatusCard('Delivery Status', originalDelivery, 'Order-time delivery');
            const payment = makeStatusCard('Payment', originalPayment, 'Order-time payment');
            paymentCard = payment.card;
            deliveryGrid = delivery.grid;
            paymentGrid = payment.grid;
            section.append(statusCards);
        }
        group.fields.forEach((field) => {
            const targetGrid = isDeliveryPaymentGroup && [
                'Payment Method', 'Amount Received', 'KPay Account', 'Pay Date',
                'Royal Statement COD Charge', 'Royal Statement Paid Charge', 'Royal Statement Paid Date'
            ].includes(field) ? paymentGrid : deliveryGrid;
            if (field === 'Payment Method' || field === 'Delivery') {
                const radioGroup = document.createElement('div');
                radioGroup.className = 'edit-radio-group';
                radioGroup.setAttribute('role', 'radiogroup');
                radioGroup.setAttribute('aria-label', field);
                const options = field === 'Payment Method'
                    ? [['KBZ Pay', 'KBZ Pay'], ['COD', 'COD']]
                    : [['Royal', 'Royal'], ['Car', 'Car']];
                const currentValue = orderField(order, field).trim().toLowerCase();
                const selectedValue = field === 'Payment Method'
                    ? currentValue === 'cod' ? 'COD' : 'KBZ Pay'
                    : ['car', 'bus gate delivery'].includes(currentValue) ? 'Car' : 'Royal';
                options.forEach(([value, text]) => {
                    const option = document.createElement('label');
                    option.className = 'payment-option';
                    const radio = document.createElement('input');
                    radio.type = 'radio';
                    radio.name = field;
                    radio.value = value;
                    radio.checked = value === selectedValue;
                    radio.required = true;
                    if (field === 'Payment Method' && value === 'COD') codPaymentRadio = radio;
                    if (field === 'Payment Method' && value === 'KBZ Pay') kbzPaymentRadio = radio;
                    if (field === 'Delivery' && value === 'Car') {
                        carDeliveryRadio = radio;
                        radio.addEventListener('change', syncPaymentForDelivery);
                    }
                    if (field === 'Delivery' && value === 'Royal') {
                        royalDeliveryRadio = radio;
                        radio.addEventListener('change', syncPaymentForDelivery);
                    }
                    if (field === 'Payment Method') radio.addEventListener('change', () => {
                        syncConditionalFields();
                        paymentReceivedStatus();
                    });
                    option.append(radio, document.createTextNode(text));
                    radioGroup.append(option);
                });
                targetGrid.append(radioGroup);
                if (field === 'Delivery') syncPaymentForDelivery();
                return;
            }
            const label = document.createElement('label');
            label.className = 'edit-field';
            const fieldLabel = document.createElement('span');
            fieldLabel.className = 'edit-field-label';
            fieldLabel.textContent = field === 'Amount Received' ? 'Received (incl. delivery fee)' : field;
            label.append(fieldLabel);
            const input = document.createElement('input');
            input.name = field;
            const fieldValue = orderField(order, field);
            const deliveryFee = Number(String(order['Delivery Fees'] || '0').replaceAll(',', ''));
            const storedReceived = Number(String(fieldValue || '0').replaceAll(',', ''));
            const enteredReceived = order['Received Amount Entered'];
            const displayValue = field === 'Amount Received'
                ? String(enteredReceived !== undefined && enteredReceived !== ''
                    ? Number(String(enteredReceived).replaceAll(',', ''))
                    : storedReceived > 0 ? storedReceived + deliveryFee : 0)
                : fieldValue;
            if (['Pay Date', 'Delivered Date', 'Royal Statement Paid Date'].includes(field)) {
                input.type = 'date';
                input.value = dateInputValue(fieldValue);
            } else if (field.endsWith('Qty') || field === 'Total' ||
                field === 'Amount Received' || field.endsWith('Amount') ||
                field === 'Royal Shipment Weight' ||
                ['Royal Shipment Service Charge',
                    'Royal Statement COD Charge', 'Royal Statement Paid Charge'].includes(field)) {
                input.type = 'number';
                input.min = '0';
                input.step = field === 'Royal Shipment Weight' ? '0.1' : '1';
                input.inputMode = field === 'Royal Shipment Weight' ? 'decimal' : 'numeric';
                input.value = displayValue;
            } else {
                input.value = displayValue;
                input.autocomplete = 'off';
            }
            label.append(input);
            targetGrid.append(label);
            if (['car inform', 'Royal VOC No', 'Royal Shipment Weight',
                'Royal Shipment Service Charge', 'Amount Received', 'KPay Account', 'Pay Date',
                'Royal Statement COD Charge', 'Royal Statement Paid Charge',
                'Royal Statement Paid Date'].includes(field)) {
                conditionalFields[field] = label;
            }
        });
        if (!isDeliveryPaymentGroup) section.append(heading, grid);
        if (isDeliveryPaymentGroup) {
            const paymentStatus = document.createElement('div');
            paymentStatus.className = 'payment-status-preview';
            const paymentLabel = document.createElement('span');
            paymentLabel.id = 'payment-status-label';
            const paymentValue = document.createElement('strong');
            paymentValue.id = 'payment-status-preview';
            paymentValue.setAttribute('aria-live', 'polite');
            paymentStatus.append(paymentLabel, paymentValue);
            paymentCard.append(paymentStatus);
            const completeLabel = document.createElement('label');
            completeLabel.className = 'edit-complete-checkbox';
            const completeCheckbox = document.createElement('input');
            completeCheckbox.type = 'checkbox';
            completeCheckbox.name = 'Complete';
            completeCheckbox.value = 'Yes';
            completeCheckbox.checked = ['yes', 'true', '1'].includes(String(orderField(order, 'Complete')).trim().toLowerCase());
            completeCheckbox.className = 'edit-checkbox';
            completeLabel.append(completeCheckbox, document.createTextNode('Complete'));
            section.append(completeLabel);
        }
        container.append(section);
    });
    syncPaymentForDelivery();
    setActiveEditTab(0);
    document.getElementById('edit-form').elements.namedItem('Total').addEventListener('input', paymentReceivedStatus);
    document.getElementById('edit-form').elements.namedItem('Amount Received').addEventListener('input', paymentReceivedStatus);
    document.getElementById('edit-form').elements.namedItem('Royal Statement Paid Charge').addEventListener('input', paymentReceivedStatus);
    paymentReceivedStatus();
    document.getElementById('edit-status').textContent = '';
    if (scroll) document.getElementById('edit-panel').scrollIntoView({ behavior: 'smooth' });
}

document.getElementById('edit-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!selectedOrder) return;
    if (!window.confirm(`Save changes to order ${selectedOrder['Voucher No']} in its existing row?`)) return;
    const status = document.getElementById('edit-status');
    const button = document.getElementById('save-order');
    const updated = { voucherNo: selectedOrder['Voucher No'] };
    new FormData(event.currentTarget).forEach((value, key) => { updated[key] = String(value).trim(); });
    updated.Complete = event.currentTarget.elements.namedItem('Complete').checked;
    status.className = 'status-message';
    status.textContent = 'Saving changes…';
    button.disabled = true;
    try {
        const result = await AdminApi.updateOrder(updated);
        selectedOrder = result.order;
        status.textContent = 'Order updated in the database.';
        status.classList.add('success');
    } catch (error) {
        console.error('Unable to update the order.', error);
        status.textContent = error.message || 'Unable to save changes. Check the database API.';
        status.classList.add('error');
    } finally {
        button.disabled = false;
    }
});

const requestedVoucher = new URLSearchParams(window.location.search).get('voucher');
const editEntryStatus = document.getElementById('edit-entry-status');
if (requestedVoucher) {
    document.getElementById('edit-order-hint').textContent =
        `ဘောက်ချာ ${requestedVoucher} ကို ရွေးချယ်ပြီးပါပြီ။ ပြင်ဆင်ပြီး Save Changes ကို နှိပ်ပါ။`;
    (async () => {
        try {
            const cached = await AdminApi.refreshOrders();
            const order = cached.data.find((item) => String(item['Voucher No']) === requestedVoucher);
            if (!order) throw new Error(`Voucher ${requestedVoucher} ကို Order History ထဲမှာ မတွေ့ပါ။`);
            openOrder(order, { scroll: false });
        } catch (error) {
            console.error('Unable to open the selected order.', error);
            editEntryStatus.textContent = error.message || 'ရွေးထားသော order ကို ဖွင့်မရပါ။';
            editEntryStatus.classList.add('error');
            editEntryStatus.hidden = false;
        }
    })();
} else {
    editEntryStatus.textContent = 'Order History ထဲမှ သက်ဆိုင်ရာအမှာစာ၏ Edit ကိုနှိပ်ပြီး ဖွင့်ပါ။';
    editEntryStatus.classList.add('error');
    editEntryStatus.hidden = false;
}
