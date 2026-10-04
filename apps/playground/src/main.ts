import { createPinia } from "pinia";
import { createApp } from "vue";

import "./styles/tailwind.css";
import "@ek-aiot/2d-editor/style.css";
import App from "./App.vue";

createApp(App).use(createPinia()).mount("#app");
