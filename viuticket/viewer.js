import { loadProfile, saveHeight } from "./client.js";
import { minHeight, maxHeight, validHeight } from "./functions/height.js";
import { seatedEye } from "./audience.js";

const guestKey = "viuticket.guest.heightCm";
function localHeight() {
  try {
    const value = Number(localStorage.getItem(guestKey));
    if (validHeight(value)) return value;
  } catch {}
  return null;
}
export function parseHeight(value) {
  const text = value.trim().toLowerCase();
  if (/^\d{2,3}(?:\s*cm)?$/.test(text)) return parseInt(text, 10);
  if (/^\d[,.]\d{1,2}(?:\s*m)?$/.test(text))
    return Math.round(parseFloat(text.replace(",", ".")) * 100);
  return NaN;
}

export function viewer(changed) {
  let owner = null,
    cm = localHeight(),
    busy = false,
    message = "",
    activeForm;
  const eye = () => seatedEye(cm);
  const label = () =>
    busy ? "Atualizando…" : cm ? cm + " cm" : "Altura padrão";
  function syncForm() {
    if (!activeForm?.isConnected) return;
    const form = activeForm;
    form.querySelector("#heightCm").value = cm ?? "";
    for (const field of form.querySelectorAll("input,button"))
      field.disabled = busy;
    form.querySelector("#resetHeight").hidden = cm == null && !message;
    form.querySelector("#heightResult").textContent = message;
  }
  async function switchUser(next) {
    if (next?.uid === owner?.uid) return;
    owner = next;
    cm = next ? null : localHeight();
    busy = !!next;
    message = "";
    activeForm = null;
    changed();
    if (!next) return;
    try {
      const data = await loadProfile(next);
      if (owner !== next) return;
      cm = validHeight(data.heightCm) ? data.heightCm : null;
    } catch {
      if (owner !== next) return;
      message = "Não foi possível carregar a altura. Usamos a câmera padrão.";
    }
    busy = false;
    syncForm();
    changed();
  }
  function attach(container, closeOnSave = false) {
    const form = document.createElement("form");
    form.className = "height-form";
    activeForm = form;
    form.innerHTML = `
      <label for="heightCm">Minha altura</label>
      <small id="heightHelp">Informe sua altura em pé, como 175 cm ou 1,75 m. Estimamos a altura dos olhos quando você está sentado.</small>
      <div class="height-fields">
        <input type="text" id="heightCm" inputmode="decimal" placeholder="Ex. 175" autocomplete="off" maxlength="8" aria-describedby="heightHelp heightResult">
        <button id="saveHeight" type="submit">Salvar altura</button>
      </div>
      <small>${owner ? "Preferência privada da sua conta." : "Como visitante, você salva a altura neste navegador."} A altura das outras pessoas é simulada.</small>
      <button id="resetHeight" type="button">Apagar altura e usar padrão</button>
      <small id="heightResult" role="status"></small>`;
    container.appendChild(form);
    syncForm();
    const result = form.querySelector("#heightResult"),
      input = form.querySelector("#heightCm");
    async function save(value) {
      if (busy || form !== activeForm) return;
      const current = owner;
      busy = true;
      for (const field of form.querySelectorAll("input,button"))
        field.disabled = true;
      result.textContent = "Salvando…";
      let saved = false;
      try {
        if (current) await saveHeight(current, value);
        else if (value === null) localStorage.removeItem(guestKey);
        else localStorage.setItem(guestKey, String(value));
        if (owner !== current) return;
        cm = value;
        saved = true;
        message = cm
          ? "Altura salva. Olhos a cerca de " +
            Math.round(eye() * 100) +
            " cm do piso da fileira."
          : "Altura removida. Câmera padrão restaurada.";
      } catch {
        if (owner !== current) return;
        message = "Não foi possível salvar. Tente novamente.";
      }
      busy = false;
      syncForm();
      if (!saved) {
        if (form === activeForm) input.value = value ?? "";
        changed();
        return;
      }
      changed();
      if (closeOnSave && form === activeForm && form.isConnected)
        form.closest("dialog").close();
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      const value = parseHeight(input.value);
      if (!validHeight(value)) {
        result.textContent =
          "Informe uma altura entre " + minHeight + " e " + maxHeight + " cm.";
        input.focus();
        return;
      }
      save(value);
    };
    form.querySelector("#resetHeight").onclick = () => save(null);
  }
  return {
    switchUser,
    attach,
    eye,
    label,
    height: () => cm,
    loading: () => busy,
  };
}
