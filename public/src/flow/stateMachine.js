import * as THREE from 'three';
import { SKYBOX_OFFER, STANDS } from '../config/match.js';

export function createStateMachine({ engine, cameraRig, seats, skyboxRoom, viewThumbnail, hud, isPhone }) {
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  let mode = 'AERIAL'; // AERIAL | STAND | BLOCK | SEAT | VIEW | SKYBOX | SKYBOX_VIEW
  let currentStandId = null;
  let currentBlock = null;
  let selectedSeat = null;
  let previewStandId = null;
  let previewBlockId = null;
  let previewSeatKey = null;
  let ticketModalOpen = false;

  let pointerDownPos = null;
  let pointerMoved = false;

  function worldToScreen(worldPos) {
    const v = worldPos.clone().project(engine.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      visible: v.z < 1,
    };
  }

  function raycastSeats(clientX, clientY) {
    pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
    pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, engine.camera);
    const targets = seats.getRaycastTargets(mode);
    const hits = raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;
    const hit = hits[0];
    const block = hit.object.userData.block;
    if (!block || typeof hit.instanceId !== 'number') return null;
    const seat = block.seats[hit.instanceId];
    return { block, seat, point: hit.point };
  }

  function updateHoverFromPoint(clientX, clientY) {
    if (cameraRig.isFlying() || ticketModalOpen) return;
    if (mode === 'VIEW' || mode === 'SKYBOX' || mode === 'SKYBOX_VIEW') {
      hud.hideFloatingChips();
      return;
    }

    const hit = raycastSeats(clientX, clientY);
    if (!hit) {
      if (mode === 'AERIAL') {
        if (seats.setHoveredStand(null)) engine.markDirty();
      } else if (mode === 'STAND') {
        if (seats.setHoveredBlock(null)) engine.markDirty();
      }
      hud.hideFloatingChips();
      engine.renderer.domElement.style.cursor = 'grab';
      return;
    }

    if (mode === 'AERIAL') {
      const stand = seats.standStats[hit.block.standId];
      if (seats.setHoveredStand(stand.id)) engine.markDirty();
      const pos = isPhone ? worldToScreen(hit.point) : { x: clientX, y: clientY };
      hud.showStandChip({
        standName: stand.name,
        freeCount: stand.freeCount,
        minPrice: stand.minPrice,
        x: pos.x,
        y: pos.y,
      });
      engine.renderer.domElement.style.cursor = 'pointer';
    } else if (mode === 'STAND') {
      const block = hit.block;
      if (seats.setHoveredBlock(block.id)) engine.markDirty();
      const screenPt = worldToScreen(block.centerPos.clone().add(new THREE.Vector3(0, 3, 0)));
      hud.showBlockChip({
        standName: block.standName,
        tierName: block.tierName,
        blockId: block.id,
        freeCount: block.freeCount,
        price: block.price,
        x: isPhone ? screenPt.x : clientX,
        y: isPhone ? screenPt.y : clientY,
      });
      engine.renderer.domElement.style.cursor = 'pointer';
    } else if (mode === 'BLOCK' || mode === 'SEAT') {
      if (currentBlock && hit.block.id === currentBlock.id) {
        const s = hit.seat;
        const pos = isPhone ? worldToScreen(s.position) : { x: clientX, y: clientY };
        hud.showSeatTooltip({
          label: s.taken ? 'Taken' : `Row ${s.row} · Seat ${s.seatNumber}`,
          taken: s.taken,
          x: pos.x,
          y: pos.y,
        });
        engine.renderer.domElement.style.cursor = s.taken ? 'not-allowed' : 'pointer';
      } else {
        const block = hit.block;
        hud.showSeatTooltip({
          label: `Block ${block.id} · €${block.price}`,
          taken: false,
          x: clientX,
          y: clientY,
        });
        engine.renderer.domElement.style.cursor = 'pointer';
      }
    }
  }

  function syncHudState() {
    const standObj = currentStandId ? STANDS.find((s) => s.id === currentStandId) : null;
    hud.setState({
      mode,
      standName: standObj ? standObj.name : null,
      block: currentBlock,
      seat: selectedSeat,
      skybox: SKYBOX_OFFER,
    });
  }

  function goAerial(instant = false) {
    mode = 'AERIAL';
    currentStandId = null;
    currentBlock = null;
    selectedSeat = null;
    previewStandId = null;
    previewBlockId = null;
    previewSeatKey = null;

    seats.setHoveredStand(null);
    seats.setHoveredBlock(null);
    seats.setSelectedSeat(null);
    seats.setActiveBlock(null);
    hud.hideFloatingChips();
    syncHudState();

    const pose = cameraRig.getAerialPose();
    if (instant) {
      cameraRig.snapTo({ ...pose, mode: 'AERIAL' });
    } else {
      cameraRig.flyTo({ ...pose, mode: 'AERIAL', duration: 950, arcLift: 32, shadowExtent: 185 });
    }
  }

  function goStand(standId) {
    mode = 'STAND';
    currentStandId = standId;
    currentBlock = null;
    selectedSeat = null;
    previewStandId = null;
    previewBlockId = null;
    previewSeatKey = null;

    seats.setHoveredStand(null);
    seats.setHoveredBlock(null);
    seats.setSelectedSeat(null);
    seats.setActiveBlock(null);
    hud.hideFloatingChips();
    syncHudState();

    const pose = cameraRig.getStandPose(standId);
    cameraRig.flyTo({ ...pose, mode: 'STAND', duration: 900, arcLift: 18, shadowExtent: 155 });
  }

  function goBlock(block) {
    mode = 'BLOCK';
    currentStandId = block.standId;
    currentBlock = block;
    selectedSeat = null;
    previewBlockId = null;
    previewSeatKey = null;

    seats.setHoveredStand(null);
    seats.setHoveredBlock(null);
    seats.setSelectedSeat(null);
    seats.setActiveBlock(block);
    hud.hideFloatingChips();
    syncHudState();

    const pose = cameraRig.getBlockPose(block);
    cameraRig.flyTo({ ...pose, mode: 'BLOCK', duration: 850, shadowExtent: 95 });
  }

  async function goSeat(seat) {
    if (!seat || seat.taken) return;
    const block = seats.blocksById.get(seat.blockId);
    mode = 'SEAT';
    currentStandId = block.standId;
    currentBlock = block;
    selectedSeat = seat;
    previewSeatKey = null;

    seats.setActiveBlock(block);
    seats.setSelectedSeat(seat);
    hud.hideFloatingChips();
    syncHudState();

    const pose = cameraRig.getSeatPose(seat, block);
    cameraRig.flyTo({
      ...pose,
      mode: 'SEAT',
      duration: 750,
      shadowExtent: 65,
      onComplete: async () => {
        const thumbUrl = await viewThumbnail.captureView(seat.eyePos, seat.lookAtPos);
        if (thumbUrl && mode === 'SEAT' && selectedSeat === seat) {
          hud.setTicketThumbnail(thumbUrl);
        }
      },
    });
  }

  function goView() {
    if (!selectedSeat) return;
    mode = 'VIEW';
    hud.hideFloatingChips();
    syncHudState();
    const pose = cameraRig.getSeatViewPose(selectedSeat);
    cameraRig.flyTo({ ...pose, mode: 'VIEW', duration: 820, shadowExtent: 150 });
  }

  function goSkybox() {
    mode = 'SKYBOX';
    hud.hideFloatingChips();
    syncHudState();
    cameraRig.flyTo({
      ...skyboxRoom.skyboxViewPose,
      mode: 'SKYBOX',
      duration: 1050,
      arcLift: 12,
      shadowExtent: 140,
      onComplete: async () => {
        const thumbUrl = await viewThumbnail.captureView(
          skyboxRoom.skyboxEyePose.position,
          skyboxRoom.skyboxEyePose.target
        );
        if (thumbUrl && mode === 'SKYBOX') {
          hud.setSkyboxThumbnail(thumbUrl);
        }
      },
    });
  }

  function goSkyboxView() {
    mode = 'SKYBOX_VIEW';
    hud.hideFloatingChips();
    syncHudState();
    cameraRig.flyTo({
      ...skyboxRoom.skyboxEyePose,
      mode: 'SKYBOX_VIEW',
      duration: 800,
      shadowExtent: 150,
    });
  }

  function confirmTicket() {
    const isSkybox = mode === 'SKYBOX' || mode === 'SKYBOX_VIEW';
    if (!isSkybox && !selectedSeat) return;

    const ticketData = isSkybox
      ? {
          isSkybox: true,
          standName: 'East Stand',
          tierName: SKYBOX_OFFER.tierLabel,
          blockLabel: SKYBOX_OFFER.name,
          rowLabel: SKYBOX_OFFER.rowLabel,
          seatLabel: String(SKYBOX_OFFER.seatNumber),
          gate: SKYBOX_OFFER.gate,
          price: SKYBOX_OFFER.price,
          code: `MA-VIP-${SKYBOX_OFFER.id.toUpperCase()}-S${SKYBOX_OFFER.seatNumber}-${Date.now().toString(36).toUpperCase()}`,
        }
      : {
          isSkybox: false,
          standName: selectedSeat.standName,
          tierName: selectedSeat.tierName,
          blockLabel: `Block ${selectedSeat.blockId}`,
          rowLabel: String(selectedSeat.row),
          seatLabel: String(selectedSeat.seatNumber),
          gate: selectedSeat.gate,
          price: selectedSeat.price,
          code: `MA-${selectedSeat.blockId}-R${selectedSeat.row}-S${selectedSeat.seatNumber}-${Date.now().toString(36).toUpperCase()}`,
        };

    if (!isSkybox && selectedSeat) {
      seats.markSeatTaken(selectedSeat);
    }

    ticketModalOpen = true;
    hud.showConfirmModal(ticketData);
    goAerial(false);
  }

  function closeConfirmModal() {
    ticketModalOpen = false;
    hud.hideConfirmModal();
  }

  function goBack() {
    if (ticketModalOpen) {
      closeConfirmModal();
      return;
    }
    if (mode === 'SKYBOX_VIEW') {
      goSkybox();
    } else if (mode === 'SKYBOX') {
      if (selectedSeat) goSeat(selectedSeat);
      else goAerial();
    } else if (mode === 'VIEW') {
      if (selectedSeat) goSeat(selectedSeat);
      else goAerial();
    } else if (mode === 'SEAT') {
      if (currentBlock) goBlock(currentBlock);
      else goAerial();
    } else if (mode === 'BLOCK') {
      if (currentStandId) goStand(currentStandId);
      else goAerial();
    } else if (mode === 'STAND') {
      goAerial();
    }
  }

  function navigateBreadcrumb(targetStep) {
    if (targetStep === 'aerial') goAerial();
    else if (targetStep === 'stand' && currentStandId) goStand(currentStandId);
    else if (targetStep === 'block' && currentBlock) goBlock(currentBlock);
    else if (targetStep === 'seat' && selectedSeat) goSeat(selectedSeat);
  }

  // Pointer event handlers on WebGL canvas
  const canvas = engine.renderer.domElement;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerDownPos = { x: e.clientX, y: e.clientY };
    pointerMoved = false;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (pointerDownPos) {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) pointerMoved = true;
    }
    if (!isPhone && !pointerDownPos) {
      updateHoverFromPoint(e.clientX, e.clientY);
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (!isPhone) {
      if (mode === 'AERIAL' && seats.setHoveredStand(null)) engine.markDirty();
      if (mode === 'STAND' && seats.setHoveredBlock(null)) engine.markDirty();
      hud.hideFloatingChips();
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    const wasTap = pointerDownPos && !pointerMoved;
    pointerDownPos = null;
    if (!wasTap || cameraRig.isFlying() || ticketModalOpen) return;
    if (mode === 'VIEW' || mode === 'SKYBOX' || mode === 'SKYBOX_VIEW') return;

    const hit = raycastSeats(e.clientX, e.clientY);
    if (!hit) {
      previewStandId = null;
      previewBlockId = null;
      previewSeatKey = null;
      if (mode === 'AERIAL' && seats.setHoveredStand(null)) engine.markDirty();
      if (mode === 'STAND' && seats.setHoveredBlock(null)) engine.markDirty();
      hud.hideFloatingChips();
      return;
    }

    if (mode === 'AERIAL') {
      const standId = hit.block.standId;
      if (isPhone) {
        if (previewStandId === standId) {
          goStand(standId);
        } else {
          previewStandId = standId;
          const stand = seats.standStats[standId];
          seats.setHoveredStand(standId);
          engine.markDirty();
          const pos = worldToScreen(hit.point);
          hud.showStandChip({
            standName: stand.name,
            freeCount: stand.freeCount,
            minPrice: stand.minPrice,
            x: pos.x,
            y: pos.y,
          });
        }
      } else {
        goStand(standId);
      }
    } else if (mode === 'STAND') {
      const block = hit.block;
      if (isPhone) {
        if (previewBlockId === block.id) {
          goBlock(block);
        } else {
          previewBlockId = block.id;
          seats.setHoveredBlock(block.id);
          engine.markDirty();
          const screenPt = worldToScreen(block.centerPos.clone().add(new THREE.Vector3(0, 3, 0)));
          hud.showBlockChip({
            standName: block.standName,
            tierName: block.tierName,
            blockId: block.id,
            freeCount: block.freeCount,
            price: block.price,
            x: screenPt.x,
            y: screenPt.y,
          });
        }
      } else {
        goBlock(block);
      }
    } else if (mode === 'BLOCK' || mode === 'SEAT') {
      if (currentBlock && hit.block.id !== currentBlock.id) {
        goBlock(hit.block);
        return;
      }
      const seat = hit.seat;
      if (seat.taken) {
        const pos = worldToScreen(seat.position);
        hud.showSeatTooltip({ label: 'Taken', taken: true, x: pos.x, y: pos.y });
        return;
      }
      if (isPhone) {
        const key = `${seat.blockId}-${seat.index}`;
        if (previewSeatKey === key) {
          goSeat(seat);
        } else {
          previewSeatKey = key;
          const pos = worldToScreen(seat.position);
          hud.showSeatTooltip({
            label: `Row ${seat.row} · Seat ${seat.seatNumber}`,
            taken: false,
            x: pos.x,
            y: pos.y,
          });
        }
      } else {
        goSeat(seat);
      }
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      goBack();
    }
  });

  return {
    getMode: () => mode,
    getStateSnapshot: () => ({
      mode,
      currentStandId,
      currentBlockId: currentBlock ? currentBlock.id : null,
      selectedSeat: selectedSeat
        ? {
            blockId: selectedSeat.blockId,
            row: selectedSeat.row,
            seatNumber: selectedSeat.seatNumber,
            price: selectedSeat.price,
          }
        : null,
      ticketModalOpen,
    }),
    goAerial,
    goStand,
    goBlock,
    goSeat,
    goView,
    goSkybox,
    goSkyboxView,
    confirmTicket,
    closeConfirmModal,
    goBack,
    navigateBreadcrumb,
  };
}
