// Fixture for capture tests: a button that appears late, a dialog with a labelled input,
// a cookie banner to hide, and a long activity list to scroll to.
const slot = document.getElementById("slot");
const dialog = document.getElementById("dialog");
const input = document.getElementById("project-name");
const projects = document.getElementById("projects");
const activity = document.getElementById("activity");

for (let i = 1; i <= 60; i++) {
  const li = document.createElement("li");
  li.textContent = `Event ${i}: project updated`;
  activity.appendChild(li);
}

setTimeout(() => {
  const button = document.createElement("button");
  button.textContent = "New project";
  button.addEventListener("click", () => {
    dialog.classList.add("open");
    input.value = "";
    input.focus();
  });
  slot.appendChild(button);
}, 1000);

dialog.querySelector("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = input.value.trim();
  if (name) {
    const li = document.createElement("li");
    li.textContent = name;
    projects.appendChild(li);
  }
  dialog.classList.remove("open");
});
