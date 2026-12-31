-- Retira el historial de versiones de 0021.

drop trigger notes_keep_version on notes;
drop function notes_keep_version();
drop function restore_note_version(uuid);
drop table note_versions;
