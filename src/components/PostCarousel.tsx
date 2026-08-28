import { useState, useEffect, useRef, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type PostItem = { nicho: string; imagem: string; legenda: string };

const postsExemplos: PostItem[] = [
  {
    nicho: "Salão de Beleza",
    imagem: "https://images.unsplash.com/photo-1560066984-138dadb4c035?q=80&w=1000&auto=format&fit=crop",
    legenda: "Transformação incrível de hoje! ✨ O segredo de um cabelo saudável está no cuidado diário e no toque profissional.",
  },
  {
    nicho: "Advocacia",
    imagem: "https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=1000&auto=format&fit=crop",
    legenda: "Conhecer seus direitos é o primeiro passo para a justiça. ⚖️ No post de hoje, explicamos como funciona o novo processo civil.",
  },
  {
    nicho: "Restaurante",
    imagem: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=1000&auto=format&fit=crop",
    legenda: "Sabor que abraça! 🍝 Já conhece nosso novo prato da estação? Ingredientes frescos e tempero caseiro.",
  },
  {
    nicho: "Academia",
    imagem: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=1000&auto=format&fit=crop",
    legenda: "Seu único limite é você mesma. 💪 Treino pesado hoje para colher os resultados amanhã. Vamos juntos?",
  },
  {
    nicho: "Imobiliária",
    imagem: "https://images.unsplash.com/photo-1560518883-ce09059eeffa?q=80&w=1000&auto=format&fit=crop",
    legenda: "O lar dos seus sonhos está mais perto do que você imagina. 🏠 Agende uma visita e encante-se com cada detalhe.",
  },
  {
    nicho: "Pet Shop",
    imagem: "https://images.unsplash.com/photo-1516734212186-a967f81ad0d7?q=80&w=1000&auto=format&fit=crop",
    legenda: "Dia de banho e tosa por aqui! 🐶 Porque seu melhor amigo merece todo o carinho e cuidado do mundo.",
  }
];

export function PostCarousel() {
  const [posts, setPosts] = useState<PostItem[]>(postsExemplos);
  const [index, setIndex] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    supabase
      .from("posts_gerados")
      .select("nicho, legenda, imagem_url")
      .not("imagem_url", "is", null)
      .order("created_at", { ascending: false })
      .limit(12)
      .then(({ data }) => {
        if (data && data.length > 0) {
          setPosts(
            data.map((p) => ({
              nicho: p.nicho ?? "Hagoth",
              imagem: p.imagem_url as string,
              legenda: p.legenda,
            }))
          );
        }
      });
  }, []);

  const scrollToIndex = useCallback((i: number) => {
    const el = itemRefs.current[i];
    if (el && scrollRef.current) {
      el.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
    }
  }, []);

  const prox = useCallback(() => {
    setIndex((i) => {
      const next = (i + 1) % posts.length;
      scrollToIndex(next);
      return next;
    });
  }, [posts.length, scrollToIndex]);

  const ant = useCallback(() => {
    setIndex((i) => {
      const next = (i - 1 + posts.length) % posts.length;
      scrollToIndex(next);
      return next;
    });
  }, [posts.length, scrollToIndex]);

  // auto-scroll
  useEffect(() => {
    if (posts.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((i) => {
        const next = (i + 1) % posts.length;
        scrollToIndex(next);
        return next;
      });
    }, 4000);
    return () => clearInterval(timer);
  }, [posts.length, scrollToIndex]);

  // update index when user scrolls manually
  const handleScroll = () => {
    const container = scrollRef.current;
    if (!container) return;
    const left = container.scrollLeft;
    const childWidth = itemRefs.current[0]?.offsetWidth ?? 1;
    const i = Math.round(left / childWidth);
    setIndex((prev) => (prev !== i ? i : prev));
  };

  return (
    <div className="relative mx-auto max-w-6xl px-4 py-16">
      <div className="text-center">
        <h2 className="text-3xl font-bold">Posts criados com o Hagoth</h2>
        <p className="mt-2 text-muted-foreground">
          Gerados por clientes reais — sem designer, sem agência.
        </p>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {posts.map((post, i) => (
          <div
            key={`${post.nicho}-${i}`}
            ref={(el) => { itemRefs.current[i] = el; }}
            className="snap-start shrink-0 px-1 w-[80%] sm:w-[45%] lg:w-[23%]"
          >
            <div className="group overflow-hidden rounded-2xl border border-border bg-card transition-all duration-300 hover:shadow-xl">
              <div className="relative aspect-square overflow-hidden">
                <img
                  src={post.imagem}
                  alt={post.nicho}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                <span className="absolute top-3 left-3 rounded-full bg-background/80 px-3 py-1 text-[10px] font-bold tracking-wider backdrop-blur-sm">
                  {post.nicho.toUpperCase()}
                </span>
              </div>
              <div className="p-4">
                <p className="line-clamp-3 text-sm italic text-muted-foreground">
                  "{post.legenda}"
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-center justify-center gap-3">
        <Button variant="outline" size="icon" onClick={ant} className="rounded-full">
          <ChevronLeft className="size-4" />
        </Button>
        <div className="flex items-center gap-1.5">
          {posts.map((_, i) => (
            <button
              key={i}
              onClick={() => { setIndex(i); scrollToIndex(i); }}
              className={`h-2 rounded-full transition-all duration-300 ${
                i === index ? "w-6 bg-accent" : "w-2 bg-muted-foreground/40 hover:bg-muted-foreground/70"
              }`}
              aria-label={`Ir para o post ${i + 1}`}
            />
          ))}
        </div>
        <Button variant="outline" size="icon" onClick={prox} className="rounded-full">
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
