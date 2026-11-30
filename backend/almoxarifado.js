const express = require("express");

const router = express.Router();
const LOW_STOCK_LIMIT = 10;

function ensureInventory(db) {
  db.estoque ||= [];
  db.movimentacoes ||= [];
}

function summarizeMedication(item) {
  const lots = Array.isArray(item.lotes) ? item.lotes : [];
  const today = new Date().toISOString().slice(0, 10);
  const validLots = lots.filter(lot => lot.ativo !== false);
  const total = validLots.reduce((sum, lot) => sum + Number(lot.quantidade || 0), 0);
  const expired = validLots
    .filter(lot => lot.validade && lot.validade < today)
    .reduce((sum, lot) => sum + Number(lot.quantidade || 0), 0);
  const nextExpiry = validLots
    .filter(lot => lot.validade && lot.validade >= today && Number(lot.quantidade || 0) > 0)
    .map(lot => lot.validade)
    .sort()[0] || null;

  return {
    ...item,
    lotes: lots,
    quantidade: total,
    quantidadeTotal: total,
    quantidadeVencida: expired,
    proximoVencimento: nextExpiry,
    disponivel: item.ativo !== false && total > 0,
    ativo: item.ativo !== false
  };
}

function recordMovement(db, movement) {
  db.movimentacoes.unshift({ id: Date.now(), createdAt: new Date().toISOString(), ...movement });
}

function notFound(res) {
  return res.status(404).json({ erro: "Medicamento não encontrado." });
}

router.get("/estoque", (req, res) => {
  try {
    const db = req.readDB();
    ensureInventory(db);
    res.json(db.estoque.map(summarizeMedication));
  } catch (error) {
    console.error("Erro ao listar estoque:", error);
    res.status(500).json({ erro: "Não foi possível carregar o estoque." });
  }
});

router.post("/estoque", (req, res) => {
  try {
    const db = req.readDB();
    ensureInventory(db);
    const { nome, unidade, categoria, lote, validade } = req.body || {};
    const quantidade = Number(req.body?.quantidade);
    if (typeof nome !== "string" || !nome.trim() || !Number.isInteger(quantidade) || quantidade <= 0) {
      return res.status(400).json({ erro: "Informe o nome do medicamento e uma quantidade inteira maior que zero." });
    }
    if (!lote || !validade) {
      return res.status(400).json({ erro: "Informe o lote e a data de validade." });
    }

    const item = {
      id: Date.now(),
      nome: nome.trim(),
      unidade: String(unidade || "unidades"),
      categoria: String(categoria || "Geral"),
      ativo: true,
      lotes: [{ lote: String(lote).trim(), validade, quantidade, ativo: true }]
    };
    db.estoque.push(item);
    recordMovement(db, {
      medicamentoId: item.id,
      nome: item.nome,
      tipo: "entrada",
      quantidade,
      unidade: item.unidade,
      lote: String(lote).trim(),
      validade,
      responsavel: req.body?.responsavel || "Almoxarifado"
    });
    req.writeDB(db);
    res.status(201).json({ medicamento: summarizeMedication(item), mensagem: "Medicamento cadastrado com sucesso." });
  } catch (error) {
    console.error("Erro ao cadastrar medicamento:", error);
    res.status(500).json({ erro: "Não foi possível cadastrar o medicamento." });
  }
});

router.post("/estoque/:id/entradas", (req, res) => {
  try {
    const db = req.readDB();
    ensureInventory(db);
    const item = db.estoque.find(med => String(med.id) === String(req.params.id));
    if (!item) return notFound(res);
    const quantidade = Number(req.body?.quantidade);
    const lote = typeof req.body?.lote === "string" ? req.body.lote.trim() : "";
    const validade = req.body?.validade;
    if (!Number.isInteger(quantidade) || quantidade <= 0 || !lote || !validade) {
      return res.status(400).json({ erro: "Informe quantidade inteira, lote e data de validade válidos." });
    }

    item.lotes ||= [];
    const existing = item.lotes.find(l => l.lote === lote && l.validade === validade && l.ativo !== false);
    if (existing) existing.quantidade = Number(existing.quantidade || 0) + quantidade;
    else item.lotes.push({ lote, validade, quantidade, ativo: true });
    item.ativo = true;
    recordMovement(db, {
      medicamentoId: item.id,
      nome: item.nome,
      tipo: "entrada",
      quantidade,
      unidade: item.unidade,
      lote,
      validade,
      observacao: req.body?.observacao || "",
      responsavel: req.body?.responsavel || "Almoxarifado"
    });
    req.writeDB(db);
    res.status(201).json({ medicamento: summarizeMedication(item), mensagem: "Entrada registrada com sucesso." });
  } catch (error) {
    console.error("Erro ao registrar entrada:", error);
    res.status(500).json({ erro: "Não foi possível registrar a entrada." });
  }
});

router.post("/estoque/:id/saidas", (req, res) => {
  try {
    const db = req.readDB();
    ensureInventory(db);
    const item = db.estoque.find(med => String(med.id) === String(req.params.id));
    if (!item) return notFound(res);
    const quantidade = Number(req.body?.quantidade);
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      return res.status(400).json({ erro: "Informe uma quantidade inteira maior que zero." });
    }

    item.lotes ||= [];
    const available = item.lotes.filter(l => l.ativo !== false).reduce((sum, l) => sum + Number(l.quantidade || 0), 0);
    if (quantidade > available) {
      return res.status(409).json({ erro: `Estoque insuficiente. Disponível: ${available}.` });
    }

    let remaining = quantidade;
    const lotsUsed = [];
    for (const lot of item.lotes.filter(l => l.ativo !== false).sort((a, b) => String(a.validade || "9999").localeCompare(String(b.validade || "9999")))) {
      if (!remaining) break;
      const take = Math.min(Number(lot.quantidade || 0), remaining);
      if (!take) continue;
      lot.quantidade -= take;
      remaining -= take;
      lotsUsed.push({ lote: lot.lote, validade: lot.validade, quantidade: take });
    }
    recordMovement(db, {
      medicamentoId: item.id,
      nome: item.nome,
      tipo: "saida",
      quantidade,
      unidade: item.unidade,
      lotes: lotsUsed,
      paciente: req.body?.paciente || "",
      prescricaoId: req.body?.prescricaoId || "",
      observacao: req.body?.observacao || "",
      responsavel: req.body?.responsavel || "Almoxarifado"
    });
    req.writeDB(db);
    res.json({ medicamento: summarizeMedication(item), mensagem: "Saída registrada com sucesso." });
  } catch (error) {
    console.error("Erro ao registrar saída:", error);
    res.status(500).json({ erro: "Não foi possível registrar a saída." });
  }
});

// Registra a consulta e dispensa o medicamento na mesma gravação para manter
// o estoque consistente caso uma das operações falhe.
router.post("/estoque/:id/dispensacoes", (req, res) => {
  try {
    const db = req.readDB();
    ensureInventory(db);
    db.consultas ||= [];

    const item = db.estoque.find(med => String(med.id) === String(req.params.id));
    if (!item || item.ativo === false) return notFound(res);

    const quantidade = Number(req.body?.quantidade);
    const paciente = typeof req.body?.paciente === "string" ? req.body.paciente.trim() : "";
    if (!Number.isInteger(quantidade) || quantidade <= 0 || !paciente) {
      return res.status(400).json({ erro: "Informe o paciente e uma quantidade inteira maior que zero." });
    }

    item.lotes ||= [];
    const today = new Date().toISOString().slice(0, 10);
    const availableLots = item.lotes
      .filter(lot => lot.ativo !== false && (!lot.validade || lot.validade >= today))
      .sort((a, b) => String(a.validade || "9999").localeCompare(String(b.validade || "9999")));
    const available = availableLots.reduce((sum, lot) => sum + Number(lot.quantidade || 0), 0);
    if (quantidade > available) {
      return res.status(409).json({ erro: `Estoque válido insuficiente para ${item.nome}. Disponível: ${available}.` });
    }

    let remaining = quantidade;
    const lotsUsed = [];
    for (const lot of availableLots) {
      if (!remaining) break;
      const take = Math.min(Number(lot.quantidade || 0), remaining);
      if (take <= 0) continue;
      lot.quantidade = Number(lot.quantidade || 0) - take;
      remaining -= take;
      lotsUsed.push({ lote: lot.lote, validade: lot.validade, quantidade: take });
    }

    const now = new Date().toISOString();
    const consulta = {
      id: Date.now(),
      paciente,
      diagnostico: String(req.body?.diagnostico || ""),
      medicacao: item.nome,
      medicacaoId: item.id,
      quantidade,
      unidade: item.unidade,
      obs: String(req.body?.obs || ""),
      createdAt: now
    };
    db.consultas.push(consulta);
    recordMovement(db, {
      medicamentoId: item.id,
      nome: item.nome,
      tipo: "saida",
      quantidade,
      unidade: item.unidade,
      lotes: lotsUsed,
      paciente,
      prescricaoId: consulta.id,
      observacao: consulta.diagnostico,
      responsavel: req.body?.responsavel || "Médico"
    });

    req.writeDB(db);
    res.status(201).json({ consulta, medicamento: summarizeMedication(item), mensagem: "Consulta registrada e medicamento dispensado do estoque." });
  } catch (error) {
    console.error("Erro ao registrar consulta e dispensar medicamento:", error);
    res.status(500).json({ erro: "Não foi possível registrar a consulta e dispensar o medicamento." });
  }
});

router.delete("/estoque/:id", (req, res) => {
  try {
    const db = req.readDB();
    ensureInventory(db);
    const item = db.estoque.find(med => String(med.id) === String(req.params.id));
    if (!item) return notFound(res);
    item.ativo = false;
    recordMovement(db, {
      medicamentoId: item.id,
      nome: item.nome,
      tipo: "arquivamento",
      quantidade: 0,
      unidade: item.unidade,
      responsavel: req.body?.responsavel || "Almoxarifado"
    });
    req.writeDB(db);
    res.json({ mensagem: "Medicamento arquivado; o histórico foi preservado." });
  } catch (error) {
    console.error("Erro ao arquivar medicamento:", error);
    res.status(500).json({ erro: "Não foi possível arquivar o medicamento." });
  }
});

router.get("/movimentacoes", (req, res) => {
  try {
    const db = req.readDB();
    ensureInventory(db);
    res.json(db.movimentacoes);
  } catch (error) {
    console.error("Erro ao listar movimentações:", error);
    res.status(500).json({ erro: "Não foi possível carregar o histórico de movimentações." });
  }
});

module.exports = router;
