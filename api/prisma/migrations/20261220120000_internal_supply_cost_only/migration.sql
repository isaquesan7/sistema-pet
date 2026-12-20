-- Correct only the current commercial fields of explicitly internal products.
-- No change to costs, units, inventory, service recipes or historical prices/sales.
UPDATE "itens_catalogo" AS i
SET "precoVenda" = 0,
    "lucroBruto" = NULL,
    "markupPercentual" = NULL,
    "margemBrutaPercentual" = NULL
WHERE i."tipo" = 'PRODUTO'
  AND EXISTS (SELECT 1 FROM "produtos" AS p WHERE p."itemId" = i."id" AND p."somenteInsumo" = true)
  AND (i."precoVenda" <> 0 OR i."lucroBruto" IS NOT NULL
       OR i."markupPercentual" IS NOT NULL OR i."margemBrutaPercentual" IS NOT NULL);
