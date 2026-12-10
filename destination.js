"use strict";

const language = new URLSearchParams(location.search).get("lang");
location.replace(language === "ja" ? "interview.html?lang=ja" : "interview.html");
