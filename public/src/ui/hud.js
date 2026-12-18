import { drawQrToCanvas } from '../flow/qrCode.js';

export function createHud({ isPhone, onBack, onBreadcrumb, onUpgrade, onKeepSeat, onSkyboxView, onConfirmTicket, onChooseAnother, onCloseConfirm, onToggleSound, onRefresh }) {
  const preloader = document.getElementById('preloader');
  const preloaderFill = document.getElementById('preloader-fill');
  const hudEl = document.getElementById('hud');

  const btnBack = document.getElementById('btn-back');
  const breadcrumbsEl = document.getElementById('breadcrumbs');
  const btnSound = document.getElementById('btn-sound');
  const iconSoundOff = document.getElementById('icon-sound-off');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const soundLabel = document.getElementById('sound-label');
  const btnRefresh = document.getElementById('btn-refresh');

  const standChip = document.getElementById('stand-chip');
  const blockChip = document.getElementById('block-chip');
  const bcKicker = document.getElementById('bc-kicker');
  const bcTitle = document.getElementById('bc-title');
  const bcAvail = document.getElementById('bc-avail');
  const bcPrice = document.getElementById('bc-price');
  const seatTooltip = document.getElementById('seat-tooltip');

  const ticketCard = document.getElementById('ticket-card');
  const ticketThumb = document.getElementById('ticket-thumb');
  const tcKicker = document.getElementById('tc-kicker');
  const tcBlock = document.getElementById('tc-block');
  const tcRow = document.getElementById('tc-row');
  const tcSeat = document.getElementById('tc-seat');
  const tcGate = document.getElementById('tc-gate');
  const tcPrice = document.getElementById('tc-price');
  const btnUpgrade = document.getElementById('btn-upgrade');
  const btnKeepSeat = document.getElementById('btn-keep-seat');

  const skyboxCard = document.getElementById('skybox-card');
  const skyboxThumb = document.getElementById('skybox-thumb');
  const btnSkyboxView = document.getElementById('btn-skybox-view');
  const btnSkyboxConfirm = document.getElementById('btn-skybox-confirm');
  const btnSkyboxBack = document.getElementById('btn-skybox-back');

  const viewSummary = document.getElementById('view-summary');
  const vsKicker = document.getElementById('vs-kicker');
  const vsStand = document.getElementById('vs-stand');
  const vsPrice = document.getElementById('vs-price');
  const viewActions = document.getElementById('view-actions');
  const btnConfirmTicket = document.getElementById('btn-confirm-ticket');
  const btnChooseAnother = document.getElementById('btn-choose-another');

  const hintPill = document.getElementById('hint-pill');

  const confirmModal = document.getElementById('confirm-modal');
  const qrCanvas = document.getElementById('qr-canvas');
  const cmCode = document.getElementById('cm-code');
  const cmStand = document.getElementById('cm-stand');
  const cmBlock = document.getElementById('cm-block');
  const cmRowSeat = document.getElementById('cm-row-seat');
  const cmGatePrice = document.getElementById('cm-gate-price');
  const btnCmDone = document.getElementById('btn-cm-done');

  btnBack.addEventListener('click', onBack);
  btnUpgrade.addEventListener('click', onUpgrade);
  btnKeepSeat.addEventListener('click', onKeepSeat);
  btnSkyboxView.addEventListener('click', onSkyboxView);
  btnSkyboxConfirm.addEventListener('click', onConfirmTicket);
  btnSkyboxBack.addEventListener('click', onBack);
  btnConfirmTicket.addEventListener('click', onConfirmTicket);
  btnChooseAnother.addEventListener('click', onChooseAnother);
  btnCmDone.addEventListener('click', onCloseConfirm);

  btnSound.addEventListener('click', () => {
    const next = !btnSound.classList.contains('active');
    btnSound.classList.toggle('active', next);
    iconSoundOff.classList.toggle('hidden', next);
    iconSoundOn.classList.toggle('hidden', !next);
    soundLabel.textContent = next ? 'Sound on' : 'Sound off';
    onToggleSound(next);
  });

  btnRefresh.addEventListener('click', () => {
    // Show preloader immediately on tap so there is no blank flash
    preloader.classList.remove('hidden', 'fade-out');
    preloader.style.opacity = '1';
    preloaderFill.style.transform = 'scaleX(0.06)';
    requestAnimationFrame(() => {
      onRefresh();
    });
  });

  function setPreloadProgress(fraction) {
    const clamped = Math.max(0.06, Math.min(1, fraction));
    preloaderFill.style.transform = `scaleX(${clamped})`;
  }

  function hidePreloader() {
    setPreloadProgress(1);
    hudEl.classList.remove('hidden');
    preloader.classList.add('fade-out');
    setTimeout(() => {
      preloader.classList.add('hidden');
    }, 480);
  }

  function clampFloatingPos(x, y, padX = 115, padTop = 95) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      x: Math.max(padX, Math.min(w - padX, x)),
      y: Math.max(padTop, Math.min(h - 70, y)),
    };
  }

  function hideFloatingChips() {
    standChip.classList.add('hidden');
    blockChip.classList.add('hidden');
    seatTooltip.classList.add('hidden');
  }

  function showStandChip({ standName, freeCount, minPrice, x, y }) {
    hideFloatingChips();
    const pt = clampFloatingPos(x, y, 130, 110);
    standChip.textContent = `${standName} · ${freeCount.toLocaleString()} left · from €${minPrice}`;
    standChip.style.left = `${pt.x}px`;
    standChip.style.top = `${pt.y}px`;
    standChip.classList.remove('hidden');
  }

  function showBlockChip({ standName, tierName, blockId, freeCount, price, x, y }) {
    hideFloatingChips();
    const pt = clampFloatingPos(x, y, 135, 130);
    bcKicker.textContent = `${standName} · ${tierName}`;
    bcTitle.textContent = `Block ${blockId}`;
    bcAvail.textContent = `${freeCount.toLocaleString()} left`;
    bcPrice.textContent = String(price);
    blockChip.style.left = `${pt.x}px`;
    blockChip.style.top = `${pt.y}px`;
    blockChip.classList.remove('hidden');
  }

  function showSeatTooltip({ label, taken, x, y }) {
    hideFloatingChips();
    const pt = clampFloatingPos(x, y, 80, 90);
    seatTooltip.textContent = label;
    seatTooltip.classList.toggle('taken', Boolean(taken));
    seatTooltip.style.left = `${pt.x}px`;
    seatTooltip.style.top = `${pt.y}px`;
    seatTooltip.classList.remove('hidden');
  }

  function renderBreadcrumbs({ mode, standName, block, seat, skybox }) {
    const items = [{ label: 'Stadium', step: 'aerial' }];
    if (mode !== 'AERIAL' && standName) {
      items.push({ label: standName, step: 'stand' });
    }
    if ((mode === 'BLOCK' || mode === 'SEAT' || mode === 'VIEW') && block) {
      items.push({ label: `Block ${block.id}`, step: 'block' });
    }
    if ((mode === 'SEAT' || mode === 'VIEW') && seat) {
      items.push({ label: `Row ${seat.row} · Seat ${seat.seatNumber}`, step: 'seat' });
    }
    if (mode === 'SKYBOX' || mode === 'SKYBOX_VIEW') {
      items.push({ label: `${skybox.name} · Seat ${skybox.seatNumber}`, step: 'skybox' });
    }

    breadcrumbsEl.innerHTML = '';
    items.forEach((item, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'crumb-sep';
        sep.textContent = '›';
        breadcrumbsEl.appendChild(sep);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      const isLast = idx === items.length - 1;
      btn.className = `crumb-btn${isLast ? ' active' : ''}`;
      btn.textContent = item.label;
      if (!isLast) {
        btn.addEventListener('click', () => onBreadcrumb(item.step));
      }
      breadcrumbsEl.appendChild(btn);
    });
    breadcrumbsEl.scrollLeft = breadcrumbsEl.scrollWidth;
  }

  function getHintText(mode) {
    if (isPhone) {
      if (mode === 'AERIAL') return 'Tap a stand to see availability · Tap again to fly in';
      if (mode === 'STAND') return 'Tap a block for prices · Tap again to zoom in';
      if (mode === 'BLOCK') return 'Tap a seat to preview · Tap again to pick · Blue = taken';
      if (mode === 'SEAT') return 'Upgrade to a skybox, or keep your seat to see the view';
      if (mode === 'SKYBOX') return 'Skybox 18 · Front row · Seat 6 · €250';
      if (mode === 'VIEW' || mode === 'SKYBOX_VIEW') return 'Drag to look around · Pinch to zoom';
    } else {
      if (mode === 'AERIAL') return 'Hover a stand to see availability · Click to fly in · Drag to orbit';
      if (mode === 'STAND') return 'Hover a block to see prices · Click to zoom in · Scroll to zoom';
      if (mode === 'BLOCK') return 'Pick your seat · Blue seats are taken · Click another block to move';
      if (mode === 'SEAT') return 'Upgrade to a skybox, or keep your seat to see the view';
      if (mode === 'SKYBOX') return 'Skybox 18 · Front row · Seat 6 · €250';
      if (mode === 'VIEW' || mode === 'SKYBOX_VIEW') return 'Drag to look around · Scroll to zoom';
    }
    return '';
  }

  function setState({ mode, standName, block, seat, skybox }) {
    btnBack.classList.toggle('hidden', mode === 'AERIAL');
    renderBreadcrumbs({ mode, standName, block, seat, skybox });

    ticketCard.classList.toggle('hidden', mode !== 'SEAT');
    skyboxCard.classList.toggle('hidden', mode !== 'SKYBOX');
    const inView = mode === 'VIEW' || mode === 'SKYBOX_VIEW';
    viewSummary.classList.toggle('hidden', !inView);
    viewActions.classList.toggle('hidden', !inView);

    if (mode === 'SEAT' && seat && block) {
      tcKicker.textContent = `${seat.standName} · ${seat.tierName}`;
      tcBlock.textContent = `Block ${seat.blockId}`;
      tcRow.textContent = String(seat.row);
      tcSeat.textContent = String(seat.seatNumber);
      tcGate.textContent = seat.gate;
      tcPrice.textContent = String(seat.price);
      const diff = Math.max(0, skybox.price - seat.price);
      btnUpgrade.textContent = `Upgrade · +€${diff}`;
      ticketThumb.removeAttribute('src');
    }

    if (mode === 'SKYBOX') {
      skyboxThumb.removeAttribute('src');
    }

    if (mode === 'VIEW' && seat) {
      vsKicker.textContent = `FROM BLOCK ${seat.blockId} · ROW ${seat.row} · SEAT ${seat.seatNumber}`;
      vsStand.textContent = `${seat.standName} · ${seat.tierName}`;
      vsPrice.textContent = String(seat.price);
    } else if (mode === 'SKYBOX_VIEW') {
      vsKicker.textContent = `${skybox.name.toUpperCase()} · ${skybox.rowLabel.toUpperCase()} · SEAT ${skybox.seatNumber}`;
      vsStand.textContent = `East Stand · ${skybox.tierLabel}`;
      vsPrice.textContent = String(skybox.price);
    }

    // Hide bottom hint pill when bottom ticket card or view buttons are visible on phone
    const hideHintOnPhone = isPhone && (mode === 'SEAT' || mode === 'SKYBOX' || inView);
    hintPill.classList.toggle('hidden', hideHintOnPhone);
    hintPill.textContent = getHintText(mode);
  }

  function setTicketThumbnail(dataUrl) {
    ticketThumb.src = dataUrl;
  }

  function setSkyboxThumbnail(dataUrl) {
    skyboxThumb.src = dataUrl;
  }

  function showConfirmModal(ticketData) {
    drawQrToCanvas(qrCanvas, ticketData.code);
    cmCode.textContent = ticketData.code;
    cmStand.textContent = `${ticketData.standName} · ${ticketData.tierName}`;
    cmBlock.textContent = ticketData.blockLabel;
    cmRowSeat.textContent = `Row ${ticketData.rowLabel} · Seat ${ticketData.seatLabel}`;
    cmGatePrice.textContent = `Gate ${ticketData.gate} · €${ticketData.price}`;
    confirmModal.classList.remove('hidden');
  }

  function hideConfirmModal() {
    confirmModal.classList.add('hidden');
  }

  return {
    setPreloadProgress,
    hidePreloader,
    hideFloatingChips,
    showStandChip,
    showBlockChip,
    showSeatTooltip,
    setState,
    setTicketThumbnail,
    setSkyboxThumbnail,
    showConfirmModal,
    hideConfirmModal,
  };
}
