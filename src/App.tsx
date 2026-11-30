import { useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import Index from "./pages/Index";
import SippDetail from "./pages/SippDetail";
import About from "./pages/About";
import NotFound from "./pages/NotFound";
import { SiteAnalytics } from "@/components/SiteAnalytics";

const queryClient = new QueryClient();

// A new page starts at its top, or at the section its link names (/about#data).
const ScrollOnNavigate = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (target) {
        target.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ScrollOnNavigate />
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/sipp/:id" element={<SippDetail />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
      <SiteAnalytics />
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
