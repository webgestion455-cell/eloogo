(() => {
  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
  const menuButton = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".nav-links");
  if (menuButton && nav) {
    menuButton.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      menuButton.setAttribute("aria-expanded", String(open));
      menuButton.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
    });
    nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
      nav.classList.remove("open");
      menuButton.setAttribute("aria-expanded", "false");
    }));
  }
  const form = document.getElementById("interest-form");
  const result = document.getElementById("form-result");
  if (form && result) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      result.className = "form-result error";
      result.textContent = "Le formulaire de préinscription en ligne n'est pas encore connecté à un service sécurisé. Aucune donnée n'a été transmise. Contactez ElooGo depuis le site principal pour demander un accès anticipé.";
      result.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }
})();