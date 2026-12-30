// Confirmación explícita para las acciones que gastan dinero o cambian a dónde llegan los eventos.
// Sin `confirm: true` la herramienta no llama a la API: devuelve qué mostrarle al humano.

export const confirmParam = {
  description:
    "Debe ser true. Pon true solo después de mostrarle al usuario qué se va a hacer y recibir su aprobación explícita en esta conversación.",
};

export function pedirConfirmacion(resumen: string) {
  return {
    content: [
      {
        type: "text" as const,
        text:
          `Falta confirmación: no se hizo nada. Muéstrale al usuario este resumen y pregúntale si lo aprueba: ${resumen}. ` +
          "Si responde que sí, vuelve a llamar la herramienta con los mismos parámetros y confirm=true.",
      },
    ],
    isError: true,
  };
}
