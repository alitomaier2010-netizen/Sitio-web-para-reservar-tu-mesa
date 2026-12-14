-- Asegura la cuenta admin en una base non_stop que YA está cargada.
-- No borra ni pisa reservas, mesas ni otras cuentas: se puede correr las
-- veces que haga falta (en phpMyAdmin: elegí la base non_stop > pestaña SQL).
--
-- Con esta cuenta (usuario "alitopro2010") se entra al modo admin del mapa y
-- los cambios (posiciones de mesas, estado de reservas) se guardan en MySQL.

INSERT INTO usuarios (email, nombre_completo, password_hash, rol, activo)
VALUES (
  'alitopro2010@nonstop.local',
  'Alitopro Admin',
  '$2y$10$CQ4pyIt6cWSWJ4/s/q4twOIkNHyJcvfvpxsHiTiYOukIRncDKEwTm',
  'admin',
  TRUE
)
ON DUPLICATE KEY UPDATE
  rol = 'admin',
  activo = TRUE;

-- Control: tiene que aparecer la cuenta con rol "admin".
SELECT id, email, rol, activo FROM usuarios WHERE rol = 'admin';
