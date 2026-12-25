import { notFound } from "next/navigation";
import { getDictionary, isLocale } from "@/i18n";
import { SkinCanvas } from "@/components/skin3d/SkinCanvas";
import { HeaderLiving } from "@/components/sections/living/HeaderLiving";
import { HeroLiving } from "@/components/sections/living/HeroLiving";
import { ClosingLiving, ManifestoLiving, Poured, ResultsLiving, TreatmentsLiving } from "@/components/sections/living/LivingSections";
import { Signature } from "@/components/sections/home/Signature";
import { About } from "@/components/sections/home/About";
import { ClubTeaser } from "@/components/sections/home/ClubTeaser";
import { Testimonials } from "@/components/sections/home/Testimonials";
import { Visit } from "@/components/sections/home/Visit";
import { Footer } from "@/components/layout/Footer";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  return (
    <>
      <SkinCanvas />
      <HeaderLiving dict={dict} locale={locale} />
      <HeroLiving dict={dict} locale={locale} />
      <ManifestoLiving dict={dict} />
      <TreatmentsLiving dict={dict} locale={locale} />
      <Poured color="#f1e9e2">
        <Signature dict={dict} locale={locale} live />
      </Poured>
      <Poured color="#faf6f2">
        <About dict={dict} locale={locale} />
        <ClubTeaser dict={dict} locale={locale} />
        <ResultsLiving dict={dict} />
      </Poured>
      <Poured color="#f1e9e2">
        <Testimonials dict={dict} locale={locale} />
      </Poured>
      <Poured color="#faf6f2">
        <Visit dict={dict} locale={locale} />
      </Poured>
      <ClosingLiving dict={dict} locale={locale} />
      <Footer dict={dict} locale={locale} />
    </>
  );
}
