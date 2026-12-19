import { prepararDemo } from "../../src/adaptadores/supabase/preparar-demo";
import { servicio } from "./ayudas";

// Una vez por ejecución: usuarios y categorías de demostración listos en la base local
export default async function preparar(): Promise<void> {
  await prepararDemo(servicio());
}
