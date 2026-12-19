// Lo que el clasificador necesita de un correo. No lleva id: el modelo no debe verlo.
export type Correo = {
  nombre: string;
  email: string;
  asunto: string;
  cuerpo: string;
};
