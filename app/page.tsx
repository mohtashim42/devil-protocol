"use client";
import dynamic from "next/dynamic";
import { Loader } from "@/components/ui/Loader";
import { Nav } from "@/components/ui/Nav";
import { Systems } from "@/components/ui/Systems";
import { HomeSections } from "@/components/sections/HomeSections";

const HomeExperience = dynamic(() => import("@/components/experience/HomeExperience"), { ssr: false });

export default function Home() {
  return (
    <>
      <HomeExperience />
      <Nav home />
      <HomeSections />
      <Systems />
      <Loader />
    </>
  );
}
