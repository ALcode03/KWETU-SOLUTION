import express from "express";
import cors from "cors";
import { config } from "./config.js";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "kwetu-backend" });
});

app.listen(config.port, () => {
  console.log(`Kwetu backend listening on port ${config.port}`);
});