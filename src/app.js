(function () {
	'use strict';

	const dom = {
		userName: document.getElementById('userName'),
		userId: document.getElementById('userId'),
		balance: document.getElementById('balance'),

		panelSend: document.getElementById('panelSend'),
		panelPay: document.getElementById('panelPay'),
		panelReceive: document.getElementById('panelReceive'),

		btnSend: document.getElementById('btnSend'),
		btnPay: document.getElementById('btnPay'),
		btnReceive: document.getElementById('btnReceive'),

		sendTo: document.getElementById('sendTo'),
		sendAmount: document.getElementById('sendAmount'),
		doSend: document.getElementById('doSend'),

		payCode: document.getElementById('payCode'),
		payAmount: document.getElementById('payAmount'),
		doPay: document.getElementById('doPay'),

		receiveAmount: document.getElementById('receiveAmount'),
		genCode: document.getElementById('genCode'),
		qrArea: document.getElementById('qrArea'),
		qrCode: document.getElementById('qrCode'),

		historyList: document.getElementById('historyList'),

		pinModal: document.getElementById('pinModal'),
		pinInput: document.getElementById('pinInput'),
		pinCancel: document.getElementById('pinCancel'),
		pinOk: document.getElementById('pinOk')
	};

	const STORAGE_KEY = 'pp_demo_wallet_v1';

	// ストレージ層
	function readStore() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) return null;
			return JSON.parse(raw);
		} catch (e) {
			console.error('Failed to parse store', e);
			return null;
		}
	}

	function writeStore(store) {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
	}

	function initStoreIfNeeded() {
		let s = readStore();
		if (s) return s;
		const userId = `user_${Math.random().toString(36).slice(2, 10)}`;
		s = {
			user: {
				id: userId,
				name: 'Demo User',
				pin: '1234'
			},
			wallet: {
				balance: 10000
			},
			history: []
		};
		writeStore(s);
		return s;
	}

	// ユーティリティ
	function formatJPY(n) {
		try {
			return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' }).format(n);
		} catch (_) {
			return `¥${n}`;
		}
	}

	function nowIso() {
		return new Date().toISOString();
	}

	function appendHistory(kind, amount, meta) {
		const s = readStore();
		const entry = { id: `tx_${cryptoRandom()}`, kind, amount, meta, at: nowIso() };
		s.history.unshift(entry);
		writeStore(s);
	}

	function cryptoRandom() {
		try {
			const arr = new Uint32Array(1);
			crypto.getRandomValues(arr);
			return arr[0].toString(36);
		} catch (_) {
			return Math.random().toString(36).slice(2);
		}
	}

	// PIN 正規化: 全角→半角、空白除去、数字のみ
	function normalizePin(raw) {
		if (raw == null) return '';
		let s = String(raw);
		s = s.replace(/[\u3000\s\t\n\r]+/g, '');
		s = s.replace(/[\uFF10-\uFF19]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFF10 + 0x30));
		s = s.replace(/[^0-9]/g, '');
		return s;
	}

	async function promptPin() {
		return new Promise((resolve) => {
			dom.pinInput.value = '';
			dom.pinModal.hidden = false;
			dom.pinInput.focus();

			function cleanup(result) {
				dom.pinModal.hidden = true;
				dom.pinOk.removeEventListener('click', onOk);
				dom.pinCancel.removeEventListener('click', onCancel);
				dom.pinInput.removeEventListener('keydown', onKey);
				resolve(result);
			}

			function onOk() { cleanup(normalizePin(dom.pinInput.value)); }
			function onCancel() { cleanup(null); }
			function onKey(e) { if (e.key === 'Enter') onOk(); if (e.key === 'Escape') onCancel(); }

			dom.pinOk.addEventListener('click', onOk);
			dom.pinCancel.addEventListener('click', onCancel);
			dom.pinInput.addEventListener('keydown', onKey);
		});
	}

	function ensurePin(pinInput) {
		const s = readStore();
		return s.user.pin === normalizePin(pinInput);
	}

	// アクション
	async function handleSend() {
		const to = String(dom.sendTo.value || '').trim();
		const amount = Math.floor(Number(dom.sendAmount.value || '0'));
		if (!to || !to.startsWith('user_')) return alert('ユーザーIDを正しく入力してください');
		if (!Number.isFinite(amount) || amount <= 0) return alert('金額を正しく入力してください');

		const s = readStore();
		if (s.wallet.balance < amount) return alert('残高が不足しています');

		const pin = await promptPin();
		if (pin == null) return; // cancelled
		if (!ensurePin(pin)) return alert('PINが違います');

		s.wallet.balance -= amount;
		appendHistory('send', -amount, { to });
		writeStore(s);
		render();
		dom.sendAmount.value = '';
		alert('送金しました');
	}

	async function handlePay() {
		const code = String(dom.payCode.value || '').trim();
		const amount = Math.floor(Number(dom.payAmount.value || '0'));
		if (!code || !code.startsWith('PAY-')) return alert('コードを正しく入力してください');
		if (!Number.isFinite(amount) || amount <= 0) return alert('金額を正しく入力してください');

		const s = readStore();
		if (s.wallet.balance < amount) return alert('残高が不足しています');

		const pin = await promptPin();
		if (pin == null) return; // cancelled
		if (!ensurePin(pin)) return alert('PINが違います');

		s.wallet.balance -= amount;
		appendHistory('pay', -amount, { code });
		writeStore(s);
		render();
		dom.payAmount.value = '';
		alert('支払いしました');
	}

	function handleGenerateReceiveCode() {
		const amount = Math.floor(Number(dom.receiveAmount.value || '0'));
		if (!Number.isFinite(amount) || amount <= 0) return alert('金額を正しく入力してください');
		const s = readStore();
		const code = `PAY-${s.user.id}-${amount}-${cryptoRandom().slice(0, 6)}`;
		dom.qrCode.textContent = code;
		dom.qrArea.hidden = false;
	}

	// 表示
	function renderBalance(s) {
		dom.balance.textContent = formatJPY(s.wallet.balance);
		dom.userName.textContent = s.user.name;
		dom.userId.textContent = `ID: ${s.user.id}`;
	}

	function renderHistory(s) {
		const list = s.history.map((h) => {
			const signClass = h.amount >= 0 ? 'amt-pos' : 'amt-neg';
			const title = h.kind === 'send' ? `送金 → ${h.meta.to}`
				: h.kind === 'pay' ? `コード支払い (${h.meta.code})`
				: h.kind === 'receive' ? `受け取り ← ${h.meta.from}`
				: h.kind;
			return `
				<div class="history-item">
					<div>
						<div>${title}</div>
						<div class="meta">${new Date(h.at).toLocaleString()}</div>
					</div>
					<div class="${signClass}">${formatJPY(h.amount)}</div>
				</div>
			`;
		}).join('');
		dom.historyList.innerHTML = list || '<div class="history-item"><div>まだ取引がありません</div><div></div></div>';
	}

	function render() {
		const s = readStore();
		renderBalance(s);
		renderHistory(s);
	}

	function switchPanel(target) {
		dom.panelSend.hidden = target !== 'send';
		dom.panelPay.hidden = target !== 'pay';
		dom.panelReceive.hidden = target !== 'receive';
	}

	function bindEvents() {
		dom.btnSend.addEventListener('click', () => switchPanel('send'));
		dom.btnPay.addEventListener('click', () => switchPanel('pay'));
		dom.btnReceive.addEventListener('click', () => switchPanel('receive'));

		dom.doSend.addEventListener('click', handleSend);
		dom.doPay.addEventListener('click', handlePay);
		dom.genCode.addEventListener('click', handleGenerateReceiveCode);
	}

	// 初期化
	initStoreIfNeeded();
	bindEvents();
	switchPanel('send');
	render();
})();
