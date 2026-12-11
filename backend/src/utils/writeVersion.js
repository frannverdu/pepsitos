// Contador que sube cada vez que se escribe un movimiento o una categoría.
// Sirve para invalidar cachés en memoria que se arman a partir de esos datos.
let version = 0;
module.exports = {
  bump() { version++; },
  current() { return version; },
};
