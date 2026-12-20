import app from "./app.js";
app.listen(Number(process.env.PORT || 8787), () => console.log("TaskPilot API listening on port " + (process.env.PORT || 8787)));
