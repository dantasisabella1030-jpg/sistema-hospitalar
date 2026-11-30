// Atalho Ctrl + Alt + A para abrir a tela administrativa.
window.addEventListener("keydown", event => {
    if (event.ctrlKey && event.altKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        window.location.href = "admin.html";
    }
});
