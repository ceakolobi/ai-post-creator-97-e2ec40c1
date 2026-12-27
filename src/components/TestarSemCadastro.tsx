import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

/** Abre um espaço de visitante, separado para cada pessoa. */
export function TestarSemCadastro({ size = "lg", className }: Pick<ButtonProps, "size" | "className">) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [abrindo, setAbrindo] = useState(false);

  async function testar() {
    if (abrindo) return;
    setAbrindo(true);
    // Quem já entrou, com conta ou como visitante, só continua.
    const { error } = user ? { error: null } : await supabase.auth.signInAnonymously();
    if (error) {
      console.error("Visitante:", error.message);
      toast.error(
        error.status === 429
          ? "Muitos testes a partir da sua internet agora. Tente mais tarde ou crie sua conta grátis."
          : "O teste não abriu agora. Você pode criar sua conta grátis.",
      );
      setAbrindo(false);
      return;
    }
    navigate({ to: "/criar" });
  }

  return (
    <Button type="button" variant="outline" size={size} className={className} onClick={testar} disabled={abrindo}>
      {abrindo ? <Loader2 className="animate-spin" /> : <Wand2 />}
      Testar sem cadastro
    </Button>
  );
}
