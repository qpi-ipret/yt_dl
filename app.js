// ====== 설정: 본인 백엔드 주소로 변경하세요 ======
const BACKEND_BASE_URL = "https://YOUR-BACKEND.example.com";

/*
백엔드 API 예시(권장)
1) 포맷 조회:  POST /api/formats      body: { url }
   -> { ok:true, formats:[{id:"137+140", label:"1080p MP4 (video+audio)", height:1080, fps:30, ext:"mp4", vcodec:"avc1", acodec:"m4a"}, ...] }

2) 다운로드:   POST /api/download     body: { url, formatId }  // formatId는 위에서 받은 id
   -> (A) { ok:true, downloadUrl:"https://.../files/xxx.mp4" }
   -> (B) 바이너리 스트림(영상) 직접 응답 + Content-Disposition
*/

const els = {
  form: document.getElementById("download-form"),
  input: document.getElementById("urlInput"),
  probeBtn: document.getElementById("probeBtn"),
  select: document.getElementById("formatSelect"),
  downloadBtn: document.getElementById("downloadBtn"),
  status: document.getElementById("status"),
  progress: document.getElementById("progress"),
  progressBar: document.querySelector("#progress .bar"),
};

function isLikelyYouTubeUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const isYouTube =
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtu.be";
    if (!isYouTube) return false;

    const hasId =
      u.searchParams.get("v")?.length >= 8 ||
      u.pathname.startsWith("/shorts/") ||
      (host === "youtu.be" && u.pathname.length > 1);

    return hasId;
  } catch {
    return false;
  }
}

function setStatus(msg, type = "info") {
  els.status.textContent = msg;
  els.status.style.color =
    type === "error" ? "var(--danger)" :
    type === "success" ? "var(--ok)" : "inherit";
}

function setProgress(pct) {
  els.progress.hidden = false;
  els.progressBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}
function resetProgress() {
  els.progressBar.style.width = "0%";
  els.progress.hidden = true;
}

function populateFormats(formats) {
  els.select.innerHTML = "";
  if (!formats || !formats.length) {
    const opt = document.createElement("option");
    opt.textContent = "가용 포맷이 없습니다";
    els.select.appendChild(opt);
    els.select.disabled = true;
    els.downloadBtn.disabled = true;
    return;
  }

  // 보기 좋게 정렬(해상도/오디오 구분)
  const sorted = [...formats].sort((a, b) => (b.height||0) - (a.height||0));
  for (const f of sorted) {
    const opt = document.createElement("option");
    opt.value = f.id; // 예: "137+140" or "22"
    const quality = f.height ? `${f.height}p` : (f.acodec && !f.vcodec ? "오디오" : "기타");
    const container = f.ext ? f.ext.toUpperCase() : "";
    const fps = f.fps ? `${f.fps}fps` : "";
    opt.textContent = `${f.label || `${quality} ${container} ${fps}`}`.trim();
    els.select.appendChild(opt);
  }
  els.select.disabled = false;
  els.downloadBtn.disabled = false;
}

async function fetchFormats(url) {
  setStatus("가용 포맷을 불러오는 중…");
  setProgress(20);
  const res = await fetch(`${BACKEND_BASE_URL}/api/formats`, {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ url })
  });
  if (!res.ok) throw new Error("포맷 조회 실패");
  const data = await res.json();
  if (!data.ok) throw new Error(data.message || "포맷 조회 중 오류");
  setProgress(40);
  return data.formats || [];
}

async function downloadSelected(url, formatId) {
  setStatus("다운로드 요청 전송…");
  setProgress(55);

  const res = await fetch(`${BACKEND_BASE_URL}/api/download`, {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ url, formatId })
  });

  setProgress(70);
  const ct = res.headers.get("content-type") || "";

  // (A) JSON으로 다운로드 URL 제공
  if (ct.includes("application/json")) {
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data?.message || "서버 오류");
    setStatus("다운로드 링크 생성됨. 전송 시작…");

    const a = document.createElement("a");
    a.href = data.downloadUrl;
    a.rel = "noopener";
    a.download = "";
    document.body.appendChild(a); a.click(); a.remove();

    setProgress(100);
    setStatus("다운로드를 시작했습니다. 브라우저의 다운로드 목록을 확인하세요.", "success");
    return;
  }

  // (B) 스트리밍 바이너리 응답
  if (ct.startsWith("video/") || ct === "application/octet-stream" || ct.includes("audio")) {
    setStatus("파일 수신 중…");
    const blob = await res.blob();
    setProgress(90);

    const urlObj = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = urlObj;

    const cd = res.headers.get("content-disposition");
    const match = cd && /filename\*?=(?:UTF-8'')?([^;]+)/i.exec(cd);
    a.download = match ? decodeURIComponent(match[1].replace(/(^"|"$)/g, "")) : "download";

    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(urlObj);

    setProgress(100);
    setStatus("다운로드를 시작했습니다. 브라우저의 다운로드 목록을 확인하세요.", "success");
    return;
  }

  throw new Error("예상치 못한 응답 형식입니다.");
}

// 이벤트 바인딩
els.input.addEventListener("input", () => {
  const valid = isLikelyYouTubeUrl(els.input.value.trim());
  els.probeBtn.disabled = !valid;
  els.downloadBtn.disabled = true;
  els.select.disabled = true;
  setStatus(valid ? "‘옵션 불러오기’를 눌러 가능한 화질을 확인하세요." : "유효한 유튜브 링크를 입력하세요.");
});

els.probeBtn.addEventListener("click", async () => {
  const url = els.input.value.trim();
  if (!isLikelyYouTubeUrl(url)) return;

  els.probeBtn.disabled = true;
  resetProgress();
  try {
    const formats = await fetchFormats(url);
    populateFormats(formats);
    setProgress(60);
    setStatus("옵션을 선택한 뒤 ‘다운로드’를 누르세요.", "success");
  } catch (e) {
    console.error(e);
    setStatus(`오류: ${e.message}`, "error");
    els.select.disabled = true;
    els.downloadBtn.disabled = true;
  } finally {
    els.probeBtn.disabled = false;
  }
});

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = els.input.value.trim();
  const formatId = els.select.value;

  if (!isLikelyYouTubeUrl(url)) {
    setStatus("유효한 유튜브 링크가 아닙니다.", "error");
    return;
  }
  if (!formatId || els.select.disabled) {
    setStatus("다운로드할 화질/포맷을 선택하세요.", "error");
    return;
  }

  els.downloadBtn.disabled = true;
  try {
    await downloadSelected(url, formatId);
  } catch (e) {
    console.error(e);
    setStatus(`오류: ${e.message}`, "error");
    resetProgress();
  } finally {
    els.downloadBtn.disabled = false;
  }
});

// 초기 상태
setStatus("유효한 유튜브 링크를 입력하세요.");
