-- El MCP remoto suma la tool `delete` (ADR 0030): los clientes OAuth pueden hacer soft delete de
-- notebooks, notes y habits. El resto de 0016 sigue igual, incluido el hard delete prohibido.
drop policy notebooks_oauth_no_soft_delete on notebooks;
drop policy notes_oauth_no_soft_delete on notes;
drop policy habits_oauth_no_soft_delete on habits;
