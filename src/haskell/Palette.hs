-- ============================================================================
--  Palette.hs  ·  Haskell (GHC, base only)
--  Colour script of the film.  Every colour is mixed in OKLab, a perceptual
--  colour space, so gradients and mood changes (void → sunset → dusk → night)
--  stay smooth and never pass through muddy greys.
--
--  Output (stdout): palettes.json  — consumed by the GLSL sky shader and the
--  Canvas renderer, so sky, hills, tree and characters share one colour script.
--
--  usage: runghc Palette.hs > palettes.json
-- ============================================================================
module Main (main) where

import Data.Char (digitToInt, intToDigit, isHexDigit, toLower)
import Data.List (intercalate)
import Numeric (showFFloat)
import System.IO (hPutStr, stderr)

-- ---------------------------------------------------------------- types --
data RGB = RGB !Double !Double !Double          -- sRGB, 0..1
data Lab = Lab !Double !Double !Double          -- OKLab

type Palette = [(String, [RGB])]                -- key → one or more colours

-- --------------------------------------------------------- conversions --
hex :: String -> RGB
hex ('#' : s) | length s == 6 && all isHexDigit s = RGB (byte 0) (byte 2) (byte 4)
  where byte i = fromIntegral (16 * digitToInt (s !! i) + digitToInt (s !! (i + 1))) / 255
hex s = error ("bad colour " ++ s)

toHex :: RGB -> String
toHex (RGB r g b) = '#' : concatMap byte [r, g, b]
  where
    byte x = let v = max 0 (min 255 (round (x * 255) :: Int))
             in map (toLower . intToDigit) [v `div` 16, v `mod` 16]

toLinear, toGamma :: Double -> Double
toLinear c | c <= 0.04045 = c / 12.92
           | otherwise    = ((c + 0.055) / 1.055) ** 2.4
toGamma c  | c <= 0.0031308 = 12.92 * c
           | otherwise      = 1.055 * (max 0 c ** (1 / 2.4)) - 0.055

cbrt :: Double -> Double
cbrt x = signum x * abs x ** (1 / 3)

toOklab :: RGB -> Lab
toOklab (RGB r' g' b') = Lab (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s)
                             (1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s)
                             (0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)
  where
    (r, g, b) = (toLinear r', toLinear g', toLinear b')
    l = cbrt (0.4122214708 * r + 0.5363015620 * g + 0.0514459929 * b)
    m = cbrt (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    s = cbrt (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)

fromOklab :: Lab -> RGB
fromOklab (Lab bl ba bb) = RGB (clamp (toGamma r)) (clamp (toGamma g)) (clamp (toGamma b))
  where
    l = (bl + 0.3963377774 * ba + 0.2158037573 * bb) ^ (3 :: Int)
    m = (bl - 0.1055613458 * ba - 0.0638541728 * bb) ^ (3 :: Int)
    s = (bl - 0.0894841775 * ba - 1.2914855480 * bb) ^ (3 :: Int)
    r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    clamp = max 0 . min 1

-- | Perceptual interpolation: the heart of the module.
lerpOklab :: RGB -> RGB -> Double -> RGB
lerpOklab x y t = fromOklab (Lab (mix l1 l2) (mix a1 a2) (mix b1 b2))
  where
    Lab l1 a1 b1 = toOklab x
    Lab l2 a2 b2 = toOklab y
    mix p q = p + (q - p) * t

-- | An n-stop gradient through a list of key colours.
gradient :: Int -> [RGB] -> [RGB]
gradient n keys = [ at (fromIntegral i / fromIntegral (n - 1)) | i <- [0 .. n - 1] ]
  where
    segs = fromIntegral (length keys - 1) :: Double
    at u = let x = u * segs
               i = min (length keys - 2) (floor x)
           in lerpOklab (keys !! i) (keys !! (i + 1)) (x - fromIntegral i)

-- | Lighten / darken by moving lightness in OKLab.
shade :: Double -> RGB -> RGB
shade dl c = let Lab l a b = toOklab c in fromOklab (Lab (l + dl) a b)

-- ---------------------------------------------------------- the script --
mood :: RGB -> RGB -> [RGB] -> RGB -> RGB -> RGB -> RGB -> RGB -> Palette
mood dusk grass skyKeys sun glow trunk blossom tint =
  [ ("sky",       gradient 8 skyKeys)
  , ("sun",       [sun, glow])
  , ("cloud",     [lerpOklab glow sun 0.35, lerpOklab (last skyKeys) dusk 0.6])
  -- atmospheric perspective: far hills sink into the dusk, near hills are grass
  , ("hills",     [ lerpOklab dusk grass t | t <- [0.2, 0.5, 0.8] ])
  , ("hillRim",   [ lerpOklab (lerpOklab dusk grass t) glow 0.55 | t <- [0.2, 0.5, 0.8] ])
  , ("grass",     [shade 0.06 grass, grass, shade (-0.08) grass])
  , ("trunk",     [shade 0.07 trunk, trunk, shade (-0.09) trunk])
  , ("blossom",   [shade 0.10 blossom, blossom, shade (-0.12) blossom, lerpOklab blossom glow 0.45])
  , ("leaf",      [shade 0.04 grass, shade (-0.05) grass])
  , ("flowers",   [ lerpOklab f tint 0.25 | f <- map hex ["#ffffff", "#ffe066", "#ff8fb8", "#b9a3ff"] ])
  , ("tint",      [tint])
  , ("rim",       [glow])
  ]

moods :: [(String, Palette)]
moods =
  [ ("void",   mood (hex "#2a6fd6") (hex "#4fc3ff")
                    (map hex ["#38d6ff", "#2fb9fb", "#2492f0", "#1a73e8"])
                    (hex "#ffffff") (hex "#bfeeff") (hex "#6b3f2e") (hex "#f58bb5") (hex "#ffffff"))
  , ("sunset", mood (hex "#6b4e8f") (hex "#58ad5c")
                    (map hex ["#26357f", "#6a55a3", "#d9799a", "#f59a6b", "#ffd98a"])
                    (hex "#fff3cf") (hex "#ffb25a") (hex "#6b3f2e") (hex "#f58bb5") (hex "#fff0e0"))
  , ("dusk",   mood (hex "#3b3470") (hex "#3f7f63")
                    (map hex ["#141c56", "#3a3584", "#8a5c9e", "#e0848a", "#f6b585"])
                    (hex "#ffe9c4") (hex "#f28b6d") (hex "#4e3040") (hex "#d77fae") (hex "#e6dcff"))
  , ("night",  mood (hex "#1b1f45") (hex "#245a52")
                    (map hex ["#050820", "#0c1240", "#1b2260", "#33307a", "#55407e"])
                    (hex "#f4f1da") (hex "#9fb4ff") (hex "#2e2238") (hex "#b07ab8") (hex "#aebcff"))
  ]

-- ------------------------------------------------------------ JSON out --
jStr :: String -> String
jStr s = "\"" ++ s ++ "\""

jPalette :: Palette -> String
jPalette p = "{" ++ intercalate ", " [ jStr k ++ ": [" ++ intercalate ", " (map (jStr . toHex) cs) ++ "]" | (k, cs) <- p ] ++ "}"

-- mood-to-mood ramps (11 steps) for transitions, also mixed in OKLab
ramp :: Palette -> Palette -> [Palette]
ramp a b = [ [ (k, zipWith (\x y -> lerpOklab x y t) xs (lookupKey k b)) | (k, xs) <- a ]
           | i <- [0 .. 10 :: Int], let t = fromIntegral i / 10 ]
  where lookupKey k = maybe (error k) id . lookup k

main :: IO ()
main = do
  let chain = zip moods (tail moods)
      moodJson = intercalate ",\n  " [ jStr n ++ ": " ++ jPalette p | (n, p) <- moods ]
      rampJson = intercalate ",\n  "
        [ jStr (n1 ++ ">" ++ n2) ++ ": [\n   " ++ intercalate ",\n   " (map jPalette (ramp p1 p2)) ++ "]"
        | ((n1, p1), (n2, p2)) <- chain ]
  putStrLn ("{\n \"space\": \"oklab\",\n \"moods\": {\n  " ++ moodJson ++ "\n },\n \"ramps\": {\n  " ++ rampJson ++ "\n }\n}")
  let Lab l _ _ = toOklab (hex "#1f8f3f")
  hPutStr stderr ("[hs] palettes: " ++ show (length moods) ++ " moods, " ++ show (length chain)
    ++ " OKLab ramps; Pin Khiao's shirt green L=" ++ showFFloat (Just 3) l "" ++ "\n")
