const toggle = document.querySelector(".evidence-toggle");
const detail = document.querySelector("#evidence-detail");

if (toggle && detail) {
  toggle.addEventListener("click", () => {
    const expanded = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!expanded));
    detail.hidden = expanded;
    toggle.querySelector(".toggle-icon").textContent = expanded ? "＋" : "−";
    toggle.firstChild.textContent = expanded
      ? "경험에서 얻은 관점 보기 "
      : "경험에서 얻은 관점 접기 ";
  });
}
