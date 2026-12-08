// js/ledger.js

let currentLedgerView = 'main';
let cachedProfileName = 'ไม่ระบุชื่อ';
let allCamps = [];
let isAdmin = false;

document.addEventListener('DOMContentLoaded', async () => {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session) {
        const { data: profile } = await supabaseClient.from('profiles').select('*').eq('id', session.user.id).single();
        if (profile) {
            cachedProfileName = profile.full_name || 'ไม่ระบุชื่อ';
            if (profile.role === 'admin') {
                isAdmin = true;
                const adminLink = document.getElementById('admin-action-link');
                if (adminLink) adminLink.classList.remove('hidden');
            }
        }
    }

    await loadCampsForLedger();
    fetchGlobalBanks();
    fetchLedgerTransactions();
});

// ================= ระบบแท็บและการแสดงผล ================= //

async function loadCampsForLedger() {
    const campSelect = document.getElementById('camp-filter');
    try {
        const { data: camps, error } = await supabaseClient.from('camps').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        allCamps = camps || [];
        if (allCamps.length > 0) {
            let optionsHTML = '<option value="all" class="font-bold text-blue-600">🌎 ดูรวมทั้งหมด (Overview)</option>';
            
            optionsHTML += allCamps.map(c => 
                `<option value="${c.id}" ${c.is_active ? 'selected' : ''}>${c.name} ${c.is_active ? '(ปัจจุบัน)' : ''}</option>`
            ).join('');
            
            campSelect.innerHTML = optionsHTML;
        } else {
            campSelect.innerHTML = '<option value="">ไม่มีข้อมูลโครงการ</option>';
        }
    } catch (e) { console.error("Load camps error:", e); }
}

window.switchLedgerTab = function(tabType) {
    currentLedgerView = tabType;
    const btnMain = document.getElementById('tab-main');
    const btnProject = document.getElementById('tab-project');
    const exportDiv = document.getElementById('project-export-actions');
    const filtersDiv = document.getElementById('ledger-filters');
    const banksDiv = document.getElementById('global-banks-container');
    
    if(tabType === 'main') {
        btnMain.className = "flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-bold bg-white text-emerald-600 shadow-sm border border-gray-100 transition-all";
        btnProject.className = "flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-all";
        if(exportDiv) exportDiv.classList.add('hidden');
        if(filtersDiv) filtersDiv.classList.add('hidden'); 
        if(banksDiv) banksDiv.classList.remove('hidden');  
    } else {
        btnProject.className = "flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-bold bg-white text-emerald-600 shadow-sm border border-gray-100 transition-all";
        btnMain.className = "flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-all";
        if(exportDiv) exportDiv.classList.remove('hidden');
        if(filtersDiv) filtersDiv.classList.remove('hidden'); 
        if(banksDiv) banksDiv.classList.add('hidden'); 
    }
    fetchLedgerTransactions();
};

window.handleFilterChange = function() { fetchLedgerTransactions(); };

function toggleActionMenu() {
    const overlay = document.getElementById('action-menu-overlay');
    if (overlay) overlay.classList.toggle('hidden');
}

// ================= โหลดข้อมูลสมุดบัญชีหน้าเว็บ ================= //

async function fetchGlobalBanks() {
    const container = document.getElementById('global-banks-container');
    try {
        const { data: banks, error } = await supabaseClient.from('bank_accounts').select('*');
        if (error) throw error;
        if (!banks || banks.length === 0) {
            container.innerHTML = '<div class="text-center py-5 text-gray-400">ยังไม่มีข้อมูลบัญชี</div>';
            return;
        }
        container.innerHTML = banks.map(b => {
            const hexColor = b.color || '#3B82F6'; 
            return `
            <div class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4">
                <div class="w-12 h-12 rounded-full border-2 flex items-center justify-center shrink-0" style="background-color: ${hexColor}15; border-color: ${hexColor}30; color: ${hexColor};">
                    <i data-lucide="building" class="w-6 h-6"></i>
                </div>
                <div>
                    <p class="text-[10px] text-gray-500 font-bold uppercase">${b.name}</p>
                    <p class="font-extrabold text-lg" style="color: ${hexColor};">${parseFloat(b.balance).toLocaleString('th-TH', {minimumFractionDigits: 2})} ฿</p>
                </div>
            </div>`;
        }).join('');
        lucide.createIcons();
    } catch (err) { console.error(err); }
}

async function fetchLedgerTransactions() {
    const container = document.getElementById('ledger-container');
    container.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-gray-400">กำลังโหลดรายการ...</td></tr>`;
    try {
        let query = supabaseClient.from('transactions').select(`*, clearances (purpose, department)`).order('created_at', { ascending: false });
        let selectedDept = 'all';
        
        if (currentLedgerView === 'project') {
            const selectedCampId = document.getElementById('camp-filter')?.value;
            selectedDept = document.getElementById('dept-filter')?.value || 'all';
            
            if (selectedCampId && selectedCampId !== 'all') {
                query = query.eq('camp_id', selectedCampId);
            }
        }
        
        const { data: trans, error } = await query;
        if (error) throw error;

        let filteredTrans = trans;
        if (currentLedgerView === 'project' && selectedDept !== 'all') {
            filteredTrans = trans.filter(t => t.clearances && t.clearances.department === selectedDept);
        }

        if (!filteredTrans || filteredTrans.length === 0) {
            container.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-gray-400 text-xs">ไม่มีรายการบันทึก</td></tr>`;
            return;
        }

        container.innerHTML = filteredTrans.map(t => {
            const isIncome = t.transaction_type === 'income' || t.transaction_type === 'donation'; 
            const dept = t.clearances?.department || '-';
            const purpose = t.clearances?.purpose || t.description || 'รายการเบิกจ่าย';
            const desc = t.description || '';

            let typeLabel = isIncome ? "เงินเข้า" : "เบิกจ่าย";
            if (desc.includes('โอนยืม:') || desc.includes('อนุมัติเบิกจ่าย')) typeLabel = "โอนยืมทดรอง";
            else if (desc.includes('รับเงินทอน:') || desc.includes('รับเงินทอนคืน')) typeLabel = "รับเงินทอนคืน";
            else if (desc.includes('จ่ายส่วนเกิน:')) typeLabel = "จ่ายชดเชยส่วนเกิน";
            else if (t.transaction_type === 'donation') typeLabel = "เงินบริจาค";
            
            const targetId = t.clearance_id ? `'${t.clearance_id}'` : null;
            
            const editBtn = isAdmin ? `<button onclick="editTransactionCamp('${t.id}', ${targetId}, '${t.camp_id}', '${dept}')" class="text-orange-500 hover:bg-orange-50 p-1.5 rounded-lg border border-orange-100" title="Hard-Edit ข้อมูล"><i data-lucide="edit-3" class="w-4 h-4"></i></button>` : '';

            return `
            <tr class="hover:bg-gray-50 border-b border-gray-50">
                <td class="p-4 text-xs text-gray-500">${new Date(t.created_at).toLocaleDateString('th-TH')}</td>
                <td class="p-4"><div class="text-xs font-bold text-gray-800">[${typeLabel}] ${cleanText(purpose)}</div></td>
                <td class="p-4 text-xs text-gray-600 font-bold">${dept}</td>
                <td class="p-4 text-right font-bold text-emerald-600 text-xs">${isIncome ? '+' + parseFloat(t.amount).toLocaleString('th-TH', {minimumFractionDigits: 2}) : '-'}</td>
                <td class="p-4 text-right font-bold text-rose-600 text-xs">${!isIncome ? '-' + parseFloat(t.amount).toLocaleString('th-TH', {minimumFractionDigits: 2}) : '-'}</td>
                <td class="p-4 text-center">
                    <div class="flex justify-center items-center gap-1">
                        ${targetId ? `<button onclick="viewLedgerDetails(${targetId})" class="text-blue-500 hover:bg-blue-50 p-1.5 rounded-lg border border-blue-100" title="ดูรายละเอียด"><i data-lucide="eye" class="w-4 h-4"></i></button>` : `<span class="w-8"></span>`}
                        ${editBtn}
                    </div>
                </td>
            </tr>`;
        }).join('');
        lucide.createIcons();
    } catch (err) { container.innerHTML = `<tr><td colspan="6" class="text-center text-red-500">${err.message}</td></tr>`; }
}

// ================= ระบบ Hard-Edit สมุดบัญชี ================= //
window.editTransactionCamp = async function(transactionId, clearanceId, currentCampId, currentDept) {
    const { value: pin } = await Swal.fire({
        title: '🔒 Hard-Edit Mode',
        text: 'การแก้ไขนี้จะเขียนทับข้อมูลและส่งผลต่อรายงานโดยตรง',
        input: 'password',
        inputLabel: 'กรุณากรอกรหัส PIN',
        inputPlaceholder: 'รหัสผ่าน...',
        showCancelButton: true,
        confirmButtonText: 'ปลดล็อก',
        cancelButtonText: 'ยกเลิก',
        confirmButtonColor: '#f97316'
    });

    if (pin !== 'Treasure@2025') {
        if (pin) Swal.fire('ปฏิเสธการเข้าถึง', 'รหัส PIN ไม่ถูกต้อง', 'error');
        return;
    }

    let optionsHTML = '<option value="ffffffff-ffff-ffff-ffff-ffffffffffff" ' + ('ffffffff-ffff-ffff-ffff-ffffffffffff' === currentCampId ? 'selected' : '') + '>ส่วนกลาง (ไม่ผูกโครงการ)</option>';
    allCamps.forEach(c => {
        optionsHTML += `<option value="${c.id}" ${c.id === currentCampId ? 'selected' : ''}>${c.name}</option>`;
    });

    const depts = [
        "ส่วนกลาง", "อำนวยการ (ประธาน/ รองประธาน)", "เลขานุการ", "เหรัญญิก", 
        "โครงงาน", "อุปกรณ์", "สถานที่", "สวัสดิการ", "สัมพันธ์ชาวบ้าน", 
        "PR", "สปอนเซอร์", "ทะเบียน", "สันทนาการ"
    ];
    let deptOptionsHTML = '<option value="">-- ไม่ระบุฝ่าย (ปล่อยว่าง) --</option>';
    depts.forEach(d => {
        deptOptionsHTML += `<option value="${d}" ${d === currentDept ? 'selected' : ''}>${d}</option>`;
    });

    const { value: formValues, isConfirmed } = await Swal.fire({
        title: '✏️ แก้ไขข้อมูลบัญชีระดับลึก',
        html: `
            <div class="text-left mt-4 space-y-4">
                <div>
                    <label class="block text-sm font-bold text-gray-700 mb-2">ย้ายโครงการ:</label>
                    <select id="swal-edit-camp" class="w-full border border-gray-300 rounded-xl p-3 text-sm font-medium focus:ring-2 focus:ring-orange-500 outline-none">
                        ${optionsHTML}
                    </select>
                </div>
                <div>
                    <label class="block text-sm font-bold text-gray-700 mb-2">แก้ไขฝ่าย (Department):</label>
                    <select id="swal-edit-dept" class="w-full border border-gray-300 rounded-xl p-3 text-sm font-medium focus:ring-2 focus:ring-orange-500 outline-none">
                        ${deptOptionsHTML}
                    </select>
                </div>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'บันทึกการเปลี่ยนแปลง',
        cancelButtonText: 'ยกเลิก',
        confirmButtonColor: '#10b981',
        preConfirm: () => {
            return {
                newCampId: document.getElementById('swal-edit-camp').value,
                newDept: document.getElementById('swal-edit-dept').value
            };
        }
    });

    if (isConfirmed && formValues) {
        Swal.fire({ title: 'กำลังเขียนทับข้อมูล...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });
        try {
            const { newCampId, newDept } = formValues;

            if (clearanceId) {
                const { error: clError } = await supabaseClient.from('clearances').update({ camp_id: newCampId, department: newDept }).eq('id', clearanceId);
                if (clError) throw clError;

                const { error: txAllError } = await supabaseClient.from('transactions').update({ camp_id: newCampId }).eq('clearance_id', clearanceId);
                if (txAllError) throw txAllError;
            } else {
                const { error: txError } = await supabaseClient.from('transactions').update({ camp_id: newCampId }).eq('id', transactionId);
                if (txError) throw txError;
            }

            Swal.fire('สำเร็จ', 'เขียนทับข้อมูลบัญชีเรียบร้อยแล้ว', 'success');
            fetchLedgerTransactions();
        } catch (err) {
            Swal.fire('ข้อผิดพลาด', err.message, 'error');
        }
    }
};

window.viewLedgerDetails = async function(clearanceId) {
    const modal = document.getElementById('details-modal');
    const content = document.getElementById('modal-content');
    modal.classList.remove('hidden');
    content.innerHTML = '<div class="text-center py-10 text-gray-400">กำลังโหลด...</div>';
    
    try {
        const { data: clearance } = await supabaseClient.from('clearances').select('*, profiles!user_id(full_name), camps(name)').eq('id', clearanceId).single();
        const { data: items } = await supabaseClient.from('clearance_items').select('*').eq('clearance_id', clearanceId);
        
        let itemsHTML = (items || []).map((item, i) => `<div class="flex justify-between text-xs py-1"><span>${i+1}. ${item.description}</span><span class="font-bold">${parseFloat(item.amount).toLocaleString('th-TH')} ฿</span></div>`).join('');
        
        // 🌟 เพิ่มส่วนดึงรูปหลักฐาน (สลิปโอนเงิน / ใบเสร็จ / PDF)
        let evidenceHTML = '';
        let receiptFiles = [];
        if (clearance.receipt_image_url) {
            try {
                const parsed = JSON.parse(clearance.receipt_image_url);
                if (Array.isArray(parsed)) receiptFiles = parsed;
                else receiptFiles = [clearance.receipt_image_url];
            } catch (e) {
                receiptFiles = [clearance.receipt_image_url];
            }
        }
        
        if (receiptFiles.length > 0) {
            evidenceHTML += `<div class="mb-3"><p class="text-[10px] font-bold text-gray-500 mb-1 uppercase tracking-wider">หลักฐาน/ใบเสร็จ</p><div class="grid grid-cols-2 gap-2">`;
            evidenceHTML += receiptFiles.map(url => url.toLowerCase().includes('.pdf')
                 ? `<a href="${url}" target="_blank" class="p-2 bg-red-50 text-red-600 rounded text-[10px] font-bold border border-red-100 text-center flex flex-col items-center justify-center"><i data-lucide="file-text" class="w-4 h-4 mb-1"></i> ดูไฟล์ PDF</a>`
                 : `<a href="${url}" target="_blank" class="block rounded border border-gray-200 overflow-hidden"><img src="${url}" class="w-full h-24 object-cover"></a>`
            ).join('');
            evidenceHTML += `</div></div>`;
        }
        
        if (clearance.advance_slip_url) evidenceHTML += `<div class="mb-3"><p class="text-[10px] font-bold text-blue-500 mb-1 uppercase tracking-wider">สลิปเงินทดรองจ่าย</p><a href="${clearance.advance_slip_url}" target="_blank" class="block w-1/2 rounded border border-blue-200 overflow-hidden shadow-sm"><img src="${clearance.advance_slip_url}" class="w-full h-24 object-cover"></a></div>`;
        if (clearance.refund_slip_url) evidenceHTML += `<div class="mb-3"><p class="text-[10px] font-bold text-green-500 mb-1 uppercase tracking-wider">สลิปคืนเงินส่วนต่าง</p><a href="${clearance.refund_slip_url}" target="_blank" class="block w-1/2 rounded border border-green-200 overflow-hidden shadow-sm"><img src="${clearance.refund_slip_url}" class="w-full h-24 object-cover"></a></div>`;
        if (clearance.reimburse_slip_url) evidenceHTML += `<div class="mb-3"><p class="text-[10px] font-bold text-purple-500 mb-1 uppercase tracking-wider">สลิปโอนเงินชดเชย</p><a href="${clearance.reimburse_slip_url}" target="_blank" class="block w-1/2 rounded border border-purple-200 overflow-hidden shadow-sm"><img src="${clearance.reimburse_slip_url}" class="w-full h-24 object-cover"></a></div>`;
        
        // 🌟 นำ evidenceHTML ไปต่อท้ายใน Modal
        content.innerHTML = `
            <div class="space-y-2 pb-4 border-b">
                <p class="text-xs text-gray-500">โครงการ: <b>${clearance.camps?.name || 'ส่วนกลาง'}</b></p>
                <p class="text-xs text-gray-500">หัวข้อ: <b class="text-gray-800">${cleanText(clearance.purpose)}</b></p>
            </div>
            <div class="mt-4">
                <p class="text-xs font-bold text-gray-500 mb-2">รายการที่เบิก</p>
                ${itemsHTML}
                <div class="text-right mt-3"><p class="text-xl font-bold text-blue-600">${parseFloat(clearance.total_amount).toLocaleString('th-TH')} ฿</p></div>
            </div>
            <div class="pt-2 mt-4 border-t border-gray-100">
                <p class="text-xs font-bold text-gray-700 mb-2 mt-2">เอกสารอ้างอิง</p>
                ${evidenceHTML || '<p class="text-xs text-gray-400">ไม่มีเอกสารแนบ</p>'}
            </div>
        `;
        
        // อัปเดตไอคอนของ Lucide สำหรับปุ่ม PDF
        if (typeof lucide !== 'undefined') lucide.createIcons();

    } catch(err) { content.innerHTML = `<p class="text-red-500 text-center">${err.message}</p>`; }
};

window.closeModal = function() { document.getElementById('details-modal').classList.add('hidden'); };

// ================= ระบบจัดเตรียมข้อมูล Report ================= //

function cleanText(text) {
    if (!text) return '';
    let plainText = text.replace(/<[^>]*>?/gm, ''); 
    return plainText.split('|')[0].trim(); 
}

function formatMoney(amount) {
    if (!amount && amount !== 0) return '';
    const num = parseFloat(amount);
    if (num === 0) return '-';
    return num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatNet(amount) {
    const num = parseFloat(amount);
    if (num === 0) return '-';
    if (num < 0) return `(${Math.abs(num).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;
    return num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

async function getReportData() {
    const selectedCampId = document.getElementById('camp-filter').value;
    if (!selectedCampId) throw new Error("กรุณาเลือกโครงการ");
    
    let campNameForReport = 'รวมทั้งหมด (ภาพรวม)';
    let query = supabaseClient.from('clearances').select('*, camps(name)').eq('status', 'cleared');
    
    if (selectedCampId !== 'all') {
        const camp = allCamps.find(c => c.id === selectedCampId);
        if (camp) campNameForReport = camp.name;
        query = query.eq('camp_id', selectedCampId);
    }
    
    const { data: clearances } = await query;
    const safeClearances = clearances || [];

    let totalIncome = 0;
    let totalExpense = 0;
    let departmentsData = {};

    safeClearances.forEach(c => {
        const isInc = c.request_type === 'income' || c.request_type === 'other_income';
        const amt = parseFloat(c.actual_amount || c.total_amount || 0);
        
        const campPrefix = (selectedCampId === 'all' && c.camps) ? `[${c.camps.name}] ` : '';
        const purpose = campPrefix + cleanText(c.purpose);
        
        let dept = c.department || 'ส่วนกลาง';
        if (dept === 'ทั่วไป' || dept === '-') dept = 'ส่วนกลาง';

        if (isInc) totalIncome += amt;
        else totalExpense += amt;

        if (!departmentsData[dept]) {
            departmentsData[dept] = { items: [], inc: 0, exp: 0 };
        }

        if (isInc) {
            departmentsData[dept].items.push({ name: purpose, inc: amt, exp: 0 });
            departmentsData[dept].inc += amt;
        } else {
            departmentsData[dept].items.push({ name: purpose, inc: 0, exp: amt });
            departmentsData[dept].exp += amt;
        }
    });

    return { camp: { name: campNameForReport }, departmentsData, totalIncome, totalExpense, net: totalIncome - totalExpense };
}

// ================= ระบบสร้าง PDF ================= //

window.exportPDF = async function() {
    try {
        const data = await getReportData();
        
        const { value: formValues, isConfirmed } = await Swal.fire({
            title: 'ตั้งค่ารายการสรุป',
            html: `
                <div class="text-left mb-3 pb-3 border-b border-gray-100">
                    <label class="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" id="swal-show-extended" class="w-5 h-5 accent-emerald-600 cursor-pointer" checked>
                        <span class="font-bold text-gray-800 text-sm">แสดงข้อมูลสรุปบัญชีเชิงลึก</span>
                    </label>
                </div>
                <div id="extended-inputs" class="text-left space-y-3 mt-4 text-sm transition-all duration-300">
                    <div><label class="block font-bold text-gray-700 mb-1">รายรับค้างรับ (บาท)</label><input id="swal-pending-inc" type="number" class="w-full border border-gray-300 rounded-lg p-2" value="0"></div>
                    <div><label class="block font-bold text-gray-700 mb-1">เงินค่ายยกยอดมา (บาท)</label><input id="swal-brought-fwd" type="number" class="w-full border border-gray-300 rounded-lg p-2" value="0"></div>
                    <div><label class="block font-bold text-gray-700 mb-1">หนี้ค้างจ่าย (บาท)</label><input id="swal-pending-exp" type="number" class="w-full border border-gray-300 rounded-lg p-2" value="0"></div>
                    <div><label class="block font-bold text-gray-700 mb-1 text-blue-600">เงินค่ายคงเหลือจริง (บาท)</label><input id="swal-actual-balance" type="number" class="w-full border border-blue-300 bg-blue-50 rounded-lg p-2" value="0"></div>
                </div>
            `,
            didOpen: () => {
                const checkbox = document.getElementById('swal-show-extended');
                const extendedInputs = document.getElementById('extended-inputs');
                checkbox.addEventListener('change', (e) => {
                    extendedInputs.style.display = e.target.checked ? 'block' : 'none';
                });
            },
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'ดูตัวอย่าง',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#059669',
            preConfirm: () => {
                return {
                    showExtended: document.getElementById('swal-show-extended').checked,
                    pendingInc: parseFloat(document.getElementById('swal-pending-inc').value) || 0,
                    broughtFwd: parseFloat(document.getElementById('swal-brought-fwd').value) || 0,
                    pendingExp: parseFloat(document.getElementById('swal-pending-exp').value) || 0,
                    actualBalance: parseFloat(document.getElementById('swal-actual-balance').value) || 0
                }
            }
        });

        if (!isConfirmed) return;

        Swal.fire({ title: 'กำลังโหลดตัวอย่าง...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });

        const dateStr = new Date().toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const timeStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute:'2-digit' });
        
        const totalIncSum = data.totalIncome + formValues.pendingInc;
        const totalExpSum = data.totalExpense;
        const accountingBalance = formValues.broughtFwd + data.net - formValues.pendingExp;
        
        let innerHtmlStr = `
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
                .pdf-inner-wrapper { font-family: 'Sarabun', sans-serif; font-size: 14px; color: #000; text-align: left; }
                .pdf-table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 14px; }
                .pdf-th { text-align: right; padding: 8px 0; border-top: 1px solid #000; border-bottom: 1px solid #000; }
                .pdf-td { padding: 4px 0; }
                .pdf-td-num { text-align: right; padding: 4px 0; }
            </style>
            
            <div class="pdf-inner-wrapper">
                <div style="text-align: center; margin-bottom: 30px;">
                    <img src="../images/arsatu_ls.png" style="width: 140px; height: auto; display: block; margin: 0 auto 15px auto;" onerror="this.style.display='none'" alt="Logo">
                    <div style="font-weight: bold; font-size: 18px; margin-bottom: 4px;">ชุมนุมค่ายอาสาพัฒนาชนบท มหาวิทยาลัยธรรมศาสตร์</div>
                    <div style="font-weight: bold; font-size: 18px; margin-bottom: 4px;">สรุปรายการการเงิน</div>
                    <div style="font-weight: bold; font-size: 18px;">โครงการ: ${data.camp.name}</div>
                </div>
                
                <table class="pdf-table">
                    <thead>
                        <tr>
                            <th style="text-align: left; padding: 8px 0; border-top: 1px solid #000; border-bottom: 1px solid #000;">รายการ</th>
                            <th class="pdf-th" style="width: 15%;">รายรับ</th>
                            <th class="pdf-th" style="width: 15%;">รายจ่าย</th>
                            <th class="pdf-th" style="width: 18%;"></th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        const sortedDepts = Object.keys(data.departmentsData).sort((a, b) => {
            if (a === 'ส่วนกลาง') return -1;
            if (b === 'ส่วนกลาง') return 1;
            return a.localeCompare(b, 'th');
        });

        for (const dept of sortedDepts) {
            const info = data.departmentsData[dept];
            let deptLabel = dept; 
            
            innerHtmlStr += `<tr style="page-break-inside: avoid;"><td colspan="4" style="padding: 10px 0 4px 0; font-weight: bold;">${deptLabel}</td></tr>`;
            
            info.items.forEach(item => {
                innerHtmlStr += `<tr style="page-break-inside: avoid;"><td style="padding: 2px 0 2px 20px;">${item.name}</td><td class="pdf-td-num">${item.inc > 0 ? formatMoney(item.inc) : ''}</td><td class="pdf-td-num">${item.exp > 0 ? formatMoney(item.exp) : ''}</td><td class="pdf-td-num"></td></tr>`;
            });
            
            let deptNet = info.inc - info.exp;
            innerHtmlStr += `<tr style="font-weight: bold; page-break-inside: avoid;"><td style="padding: 6px 0 6px 20px;">รวม${deptLabel}</td><td class="pdf-td-num">${formatMoney(info.inc)}</td><td class="pdf-td-num">${formatMoney(info.exp)}</td><td class="pdf-td-num">${formatNet(deptNet)}</td></tr>`;
        }

        innerHtmlStr += `
                    <tr style="font-weight: bold; page-break-inside: avoid;">
                        <td style="padding: 12px 0; border-top: 1px solid #000; border-bottom: 2px solid #000;">รวมสุทธิ</td>
                        <td style="text-align: right; padding: 12px 0; border-top: 1px solid #000; border-bottom: 2px solid #000;">${formatMoney(data.totalIncome)}</td>
                        <td style="text-align: right; padding: 12px 0; border-top: 1px solid #000; border-bottom: 2px solid #000;">${formatMoney(data.totalExpense)}</td>
                        <td style="text-align: right; padding: 12px 0; border-top: 1px solid #000; border-bottom: 2px solid #000;">${formatNet(data.net)}</td>
                    </tr>
                </tbody>
            </table>
        `;

        if (formValues.showExtended) {
            innerHtmlStr += `
                <div style="margin-top: 30px; font-weight: bold; width: 65%; page-break-inside: avoid;">
                    <div style="margin-bottom: 10px;">ณ วันที่ ${dateStr}</div>
                    <table style="width: 100%; border-collapse: collapse;">
                        <tr><td class="pdf-td">รายรับรับจริง</td><td class="pdf-td-num">${formatMoney(data.totalIncome)}</td><td style="padding-left: 10px; width: 40px;">บาท</td></tr>
                        <tr><td class="pdf-td">รายรับค้างรับ</td><td class="pdf-td-num">${formValues.pendingInc > 0 ? formatMoney(formValues.pendingInc) : '-'}</td><td style="padding-left: 10px;">บาท</td></tr>
                        <tr><td class="pdf-td">รายรับรวม</td><td class="pdf-td-num">${formatMoney(totalIncSum)}</td><td style="padding-left: 10px;">บาท</td></tr>
                        
                        <tr><td style="padding: 10px 0 4px 0;">รายจ่ายจ่ายจริง</td><td style="text-align: right; padding: 10px 0 4px 0;">${formatMoney(totalExpSum)}</td><td style="padding-left: 10px; padding-top: 6px;">บาท</td></tr>
                        <tr><td class="pdf-td">รายจ่ายรวม</td><td class="pdf-td-num">${formatMoney(totalExpSum)}</td><td style="padding-left: 10px;">บาท</td></tr>
                        
                        <tr><td style="padding: 10px 0 4px 0;">เงินค่ายยกยอดมา</td><td style="text-align: right; padding: 10px 0 4px 0;">${formValues.broughtFwd > 0 ? formatMoney(formValues.broughtFwd) : '-'}</td><td style="padding-left: 10px; padding-top: 6px;">บาท</td></tr>
                        <tr><td class="pdf-td">เงินค่ายถูกใช้ทบยอดค่ายนี้ ${data.net > 0 ? '(บวกรายรับสุทธิ)' : '(หักกลบรายจ่าย)'}</td><td class="pdf-td-num">${formatNet(data.net)}</td><td style="padding-left: 10px;">บาท</td></tr>
                        <tr><td class="pdf-td">หนี้ค้างจ่าย</td><td class="pdf-td-num">${formValues.pendingExp > 0 ? formatNet(-formValues.pendingExp) : '-'}</td><td style="padding-left: 10px;">บาท</td></tr>
                        
                        <tr><td class="pdf-td">เงินค่ายคงเหลือ (ตามบัญชี)</td><td class="pdf-td-num">${formatMoney(accountingBalance)}</td><td style="padding-left: 10px;">บาท</td></tr>
                        <tr><td style="padding: 10px 0 4px 0; color: #1d4ed8;">เงินค่ายคงเหลือจริง (สมุดบัญชี)</td><td style="text-align: right; padding: 10px 0 4px 0; color: #1d4ed8;">${formValues.actualBalance > 0 ? formatMoney(formValues.actualBalance) : '-'}</td><td style="padding-left: 10px; padding-top: 6px; color: #1d4ed8;">บาท</td></tr>
                    </table>
                </div>
            `;
        } else {
            innerHtmlStr += `
                <div style="margin-top: 30px; font-weight: bold; width: 55%; page-break-inside: avoid;">
                    <div style="margin-bottom: 10px;">ณ วันที่ ${dateStr}</div>
                    <table style="width: 100%; border-collapse: collapse;">
                        <tr><td class="pdf-td">รายรับรวม</td><td class="pdf-td-num">${formatMoney(data.totalIncome)}</td><td style="padding-left: 10px; width: 40px;">บาท</td></tr>
                        <tr><td class="pdf-td">รายจ่ายรวม</td><td class="pdf-td-num">${formatMoney(data.totalExpense)}</td><td style="padding-left: 10px;">บาท</td></tr>
                        <tr><td style="padding: 10px 0 4px 0; color: #1d4ed8;">ยอดคงเหลือสุทธิ</td><td style="text-align: right; padding: 10px 0 4px 0; color: #1d4ed8;">${formatNet(data.net)}</td><td style="padding-left: 10px; padding-top: 6px; color: #1d4ed8;">บาท</td></tr>
                    </table>
                </div>
            `;
        }

        innerHtmlStr += `
            <div style="margin-top: 60px; font-size: 12px; color: #555; border-top: 1px dashed #ccc; padding-top: 15px; display: flex; justify-content: space-between; page-break-inside: avoid;">
                <div>
                    <b>พิมพ์เมื่อ:</b> ${dateStr} เวลา ${timeStr} น.<br>
                    <b>ผู้พิมพ์รายงาน:</b> ${cachedProfileName}
                </div>
                <div style="text-align: right;">
                    ออกรายงานโดยระบบ <b>ARSATU NEXT</b>
                </div>
            </div>
        </div>
        `;

        window.rawPdfHtmlContent = innerHtmlStr;

        let previewModal = document.getElementById('pdf-preview-modal');
        if (!previewModal) {
            previewModal = document.createElement('div');
            previewModal.id = 'pdf-preview-modal';
            previewModal.className = 'fixed inset-0 z-[9999] bg-gray-900/80 flex flex-col justify-start items-center overflow-y-auto hidden backdrop-blur-sm';
            document.body.appendChild(previewModal);
        }

        previewModal.innerHTML = `
            <div class="bg-gray-100 rounded-xl shadow-2xl w-full max-w-5xl flex flex-col my-4 sm:my-8 border border-gray-300">
                <div class="bg-white px-6 py-4 border-b border-gray-200 flex justify-between items-center sticky top-0 z-10 rounded-t-xl">
                    <h3 class="font-bold text-lg text-gray-800 flex items-center gap-2">
                        <i data-lucide="file-text" class="w-5 h-5 text-emerald-600"></i> ตัวอย่างเอกสารก่อนพิมพ์
                    </h3>
                    <div class="flex gap-2">
                        <button onclick="closePdfPreview()" class="px-4 py-2 text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">ยกเลิก</button>
                        <button onclick="downloadPdfFromPreview('${data.camp.name}')" class="px-4 py-2 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-colors flex items-center gap-2">
                            <i data-lucide="download" class="w-4 h-4"></i> ดาวน์โหลด PDF
                        </button>
                    </div>
                </div>
                
                <div class="p-4 sm:p-8 overflow-x-auto flex justify-center items-start min-h-[50vh] bg-gray-200 rounded-b-xl">
                    <div id="pdf-print-source" class="shadow-lg border border-gray-300 bg-white" style="width: 210mm; min-height: 297mm; padding: 15mm 20mm; box-sizing: border-box;">
                        ${innerHtmlStr}
                    </div>
                </div>
            </div>
        `;

        previewModal.classList.remove('hidden');
        document.body.style.overflow = 'hidden'; 
        if (typeof lucide !== 'undefined') lucide.createIcons();
        Swal.close();

    } catch (err) {
        Swal.fire('ข้อผิดพลาด', err.message, 'error');
    }
};

window.closePdfPreview = function() {
    const modal = document.getElementById('pdf-preview-modal');
    if (modal) modal.classList.add('hidden');
    document.body.style.overflow = 'auto';
};

window.downloadPdfFromPreview = async function(campName) {
    const sourceElement = document.getElementById('pdf-print-source');
    if (!sourceElement) {
        Swal.fire('ข้อผิดพลาด', 'ไม่พบเนื้อหาเอกสารสำหรับสร้าง PDF', 'error');
        return;
    }

    Swal.fire({ title: 'กำลังสร้างไฟล์ PDF...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });

    sourceElement.classList.remove('shadow-lg', 'border', 'border-gray-300');
    const originalMinHeight = sourceElement.style.minHeight;
    sourceElement.style.minHeight = 'auto';

    try {
        const opt = {
            margin:       0,
            filename:     `สรุปการเงิน_${campName}.pdf`,
            image:        { type: 'jpeg', quality: 1 },
            html2canvas:  { 
                scale: 2, 
                useCORS: true
            }, 
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        await html2pdf().set(opt).from(sourceElement).save();
        Swal.close();
    } catch (err) {
        Swal.fire('ข้อผิดพลาดในการโหลด PDF', err.message, 'error');
    } finally {
        sourceElement.classList.add('shadow-lg', 'border', 'border-gray-300');
        sourceElement.style.minHeight = originalMinHeight;
    }
};

// ================= ระบบดาวน์โหลดรายงาน Excel ================= //

window.exportExcel = async function() {
    Swal.fire({ title: 'กำลังสร้างไฟล์ Excel...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });
    try {
        const data = await getReportData();
        const dateStr = new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
        const timeStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute:'2-digit' });
        
        let excelData = [
            ['ชุมนุมค่ายอาสาพัฒนาชนบท มหาวิทยาลัยธรรมศาสตร์'],
            ['สรุปรายการการเงิน'],
            [`โครงการ: ${data.camp.name}`],
            [`พิมพ์เมื่อ: ${dateStr} เวลา ${timeStr} น. | ผู้พิมพ์: ${cachedProfileName}`],
            [''],
            ['รายการ', 'รายรับ', 'รายจ่าย']
        ];

        const sortedDepts = Object.keys(data.departmentsData).sort((a, b) => {
            if (a === 'ส่วนกลาง') return -1;
            if (b === 'ส่วนกลาง') return 1;
            return a.localeCompare(b, 'th');
        });

        for (const dept of sortedDepts) {
            const info = data.departmentsData[dept];
            let deptLabel = dept; 
            
            excelData.push([deptLabel, '', '']);
            info.items.forEach(item => { 
                excelData.push([`  ${item.name}`, item.inc > 0 ? item.inc : '', item.exp > 0 ? item.exp : '']); 
            });
            
            excelData.push([`รวม${deptLabel}`, info.inc, info.exp]);
        }

        excelData.push(['']);
        excelData.push(['รวมสุทธิ', data.totalIncome, data.totalExpense]);
        excelData.push(['ยอดคงเหลือสุทธิ', data.net, '']);

        const ws = XLSX.utils.aoa_to_sheet(excelData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "สรุปการเงิน");
        XLSX.writeFile(wb, `สรุปการเงิน_${data.camp.name}.xlsx`);
        Swal.close();
    } catch (err) {
        Swal.fire('ข้อผิดพลาด', err.message, 'error');
    }
};