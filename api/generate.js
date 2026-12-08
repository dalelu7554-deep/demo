const DEFAULT_MODEL = "black-forest-labs/FLUX.1-schnell";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const model =
      typeof body.model === "string" && body.model.trim()
        ? body.model.trim()
        : DEFAULT_MODEL;

    if (!prompt) {
      return res.status(400).json({ error: "請提供有效的圖片描述（prompt）" });
    }

    const hfToken = process.env.HF_TOKEN;
    if (!hfToken) {
      return res.status(500).json({ error: "伺服器尚未設定 HF_TOKEN 環境變數" });
    }

    // 依序嘗試 Router 推論路徑，避免單一端點回傳 404
    const endpoints = [
      `https://router.huggingface.co/hf-inference/models/${model}`,
      `https://router.huggingface.co/hf-inference/models/${DEFAULT_MODEL}`,
    ];

    let lastStatus = 500;
    let lastErrorDetail = "生圖請求失敗";

    for (const endpoint of endpoints) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hfToken}`,
          "Content-Type": "application/json",
          Accept: "image/png",
        },
        body: JSON.stringify({
          inputs: prompt,
        }),
      });

      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const contentType = response.headers.get("content-type") || "image/png";

        res.setHeader("Content-Type", contentType);
        res.setHeader("Cache-Control", "no-store");
        return res.status(200).send(buffer);
      }

      lastStatus = response.status;
      const errorText = await response.text();
      try {
        const parsed = JSON.parse(errorText);
        lastErrorDetail = parsed.error || errorText;
      } catch (_) {
        lastErrorDetail = errorText || `HTTP ${response.status}`;
      }

      // 若非 404（例如 401 金鑰無效或 429 額度限制），直接回傳該錯誤
      if (response.status !== 404) {
        break;
      }
    }

    return res.status(lastStatus).json({
      error: "Hugging Face 生圖請求失敗",
      detail: lastErrorDetail,
    });
  } catch (err) {
    console.error("Generate API error:", err);
    return res.status(500).json({
      error: "伺服器發生未預期錯誤",
      detail: err.message,
    });
  }
}
