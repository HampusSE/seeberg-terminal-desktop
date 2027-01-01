# Din marknad vid start

Öppna **klockan** i titelraden. Under **Översikt** ser du en sammanfattning av publika uppgifter. **Notiser** samlar träffar, **Uppföljning** visar tider och fiktiva utfall och **Inställningar** styr vad som händer nästa gång du öppnar programmet.

## Första gången

Räkneexemplet öppnas först. AI är avstängd från början. När marknadsflödet är pausat öppnas ingen automatisk brief. Du kan fortfarande öppna översikten manuellt. Starta marknadsflödet för att läsa en lokal sammanfattning med nya uppgifter. Du kan ändra dina val via klockan.

För en automatisk brief väljer du ChatGPT eller en lokal modell, ansluter, väljer modell och sparar med **Spara och aktivera AI-brief**. Standardvalet i introduktionen är varje start. Du kan välja första starten varje dag i Stockholm, enbart på begäran eller stänga av hela startvyn. Ett misslyckat automatiskt modellanrop räknas också som ett försök. Med dagsgränsen aktiv ger en omstart samma dag inget nytt automatiskt försök. Manuell granskning fungerar separat.

- **ChatGPT-plan** öppnar inloggningen hos OpenAI. [Tillgången beror på app och konto](https://developers.openai.com/siwc/quickstart). Privata klienter behöver särskild tillgång.
- **Ollama och LM Studio** söker på datorns lokala modellserver. Kontrollera själv hur servern behandlar data. Den kan vara inställd att vidarebefordra frågor.
- **Övriga tjänster** används per fråga med granskning. Du kan också kopiera underlaget. Inga gemensamma nycklar eller avgifter ingår.

## Vad får modellen?

Högst tio offentliga rubriker eller kursobservationer, källnamn, tidsstämplar, id, uppgift om senaste besök och en aktuell sammanräkning av marknaden när den är tillgänglig. Bolagsval och kursgränser kan framgå. Artiklar, konton, saldon, transaktioner, portföljbilder och journaler följer inte med. Ett anrop kan använda din kvot.

Modellen får en kort beteckning per händelse, exempelvis H1. Den kan lyfta högst tre händelser, var och en med en egen källrad. Terminalen knyter varje rad till originalet från just detta anrop, även om flödet hunnit ändras. Den visar också antalet valda och övriga händelser. Om modellen väljer en tom lista får du ett lokalt besked om det.

Terminalen kontrollerar format, källkopplingar och att bara kursobservationer får ett fiktivt uppföljningsval. Fel ger en förklaring i den lokala översikten utan nytt automatiskt anrop. Modellsvar sparas inte i databasen. En giltig hänvisning kan fortfarande innehålla en feltolkning. Läs originalet via källan. Texten har inga verktyg eller orderbehörigheter.

**Kom ihåg ChatGPT** är ett separat val. Med det sparas en förnyelseuppgift för samma profil i `chatgpt.dpapi`. Windows [DPAPI](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) skyddar filen för ditt konto. Program som körs som du kan fortfarande utgöra en risk. Kopiera aldrig filen. **Koppla från och glöm ChatGPT** rensar lokalt och försöker [återkalla anslutningen](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions). Kontrollera hos OpenAI om återkallelsen misslyckas. BankID och bankens session är separata.

## Sedan sist

Terminalen använder senast sparad aktivitet som brytpunkt. Den väntar på de publika flödena och kan börja sammanfatta redan mottagna uppgifter efter cirka tolv sekunder. Första vyn kan visa tidigare uppgifter medan källorna laddas. En källas hämtningstid säger inget om senaste affär eller om rubriken var känd vid en viss kursrörelse.

I datamappen finns `briefing.sqlite` med inställningar, senast kända marknadsbild, bevakningar och mätningar. Som mest sparas 600 händelser i 14 dagar och 300 fiktiva prov i 30 dagar. AI-texten visas i minnet. Dela inte din datamapp. Samma rubrik, orderbok och tider ger en post med upp till sex källhänvisningar. En senare rättelse på samma länk kan ersätta en tidigare version i urvalet. Vid lika vikt visas nyast först, därefter lägst händelse-id. Täckningen beror på vad källorna fortfarande visar vid nästa hämtning. Missade händelser kan förekomma.

## Prova en bevakning

1. Slå på **Notiser i terminalen** och spara. Välj **Viktiga nyheter** om du vill ha träffar på exempelvis vinstvarning, handelsstopp och rapport. Urvalet bygger på ord i rubriken. Vissa utländska meddelanden och derivat filtreras bort. Kontrollera alltid handelsplatsen.
2. Öppna **Notiser**, sök ett svenskt aktieslag i SEK på XSTO och spara en gräns. Max 30 regler. Första användbara kursen är startvärde. Nästa observerade passage kan ge en träff per regel och handelsdag. Det händer inget om kursen redan ligger på vald sida när du börjar.
3. **Rekyl efter nedgång** är ett separat val. Det kräver en dagsförändring från −6 till −2 procent, en uppgång på minst 0,5 procent sedan föregående färska kontroll, minst 1 miljon kronor omsatt, kurs från 5 kronor och en spread på högst 0,30 procent. Träffen betyder att priset rört sig. Fortsatt uppgång är osäker.
4. Du kan även välja en neutral [Windows-avisering](https://v2.tauri.app/plugin/notification/) när appen ligger i bakgrunden. Systemaviseringen kräver installerad app och stöd i Windows. I den portabla versionen finns klockan och olästa träffar.

Appen måste köras med publika uppdateringar på. Viloläge, paus och nätavbrott kan ge luckor. Kursregler kräver högst två minuter gamla uppgifter under ordinarie handel före stängningsauktionen. Det är ingen bekräftelse på realtid. [Kontrollintervallen](Marknad.md#när-uppdateras-uppgifterna) sätter gränser för hur tidigt något kan synas.

## Vad följs upp?

I **Uppföljning** kan du välja de första eller sista 30 minuterna, rapporter och besked eller alla nya rubriker. Median och 95:e percentil gäller från publicering eller uppdatering till första mottagning. Visning mäter tiden därifrån tills raden syns i översikten. Väntan på att öppna vyn ingår. Fel och luckor gäller hela flödet.

För träffar med tillräcklig omsättning och användbara prispar följer terminalen utfallet med 125 fiktiva kronor per tillfälle. Ett eventuellt AI-val låses före minut fem. Första tillåtna säljkurs under minut 5–8 används för ett hypotetiskt köp och köpkurs under minut 30–33 för sälj. Endast hela aktier räknas. Saknas en giltig observation blir utfallet okänt. Avgiftsfallen är noll, 0,1 procent med minst 1 krona per sida eller minst 2 kronor med 0,20 procents extra glidning per sida. Jämför antalet prov i varje fall. Ett avstående räknas som noll i den parade jämförelsen.

Det här är separata räkneexempel. Kapitalet kan överlappa mellan prov och summeringen är ingen portföljavkastning. Seriösa slutsatser kräver oberoende prov, täckning av missar och kontroll av priser, kostnader och möjliga avslut. Varken AI eller notiser startar handel.
