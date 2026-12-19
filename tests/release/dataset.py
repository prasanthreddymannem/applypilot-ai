"""Release QA fixtures. English, fictional. Keep fixed across candidate builds."""
# Name, role, employer, year, degree, school, skills, project, distinction.
PEOPLE = [
    ("Leila Noor","Accessibility Engineer","Cobalt Press",2016,"BA Design","Harbor School",["WCAG","ARIA","NVDA"],"Reader Lab","Inclusive Design Prize"),
    ("Arjun Menon","Embedded Developer","Moss Signal",2017,"BE Electronics","Elm Institute",["C","FreeRTOS","SPI"],"Meter Bridge","Hardware Challenge Winner"),
    ("Luca Silva","Systems Analyst","Jetty Freight",2018,"MSc Logistics","Dock University",["SAP","Power BI","DAX"],"Fleet Forecast","Quarterly Impact Award"),
    ("Iris Wu","Mobile Engineer","Satin Works",2019,"BEng Software","Quartz College",["Swift","UIKit","XCTest"],"Pocket Atlas","Mobile Product Finalist"),
    ("Rosa Perez","Data Architect","Aurora Print",2015,"BSc Statistics","Hill Institute",["Snowflake","dbt","Airflow"],"Catalog Lineage","Data Quality Award"),
    ("Ali Sultan","Firmware Engineer","Photon Workshop",2014,"Diploma Electronics","Cedar Academy",["C++","I2C","JTAG"],"Optical Relay","Research Grant"),
    ("Lynn Moss","Site Lead","Grey Works",2013,"MBA Operations","Field School",["Ansible","Packer","Vault"],"Recovery Site","Continuity Prize"),
    ("Helen O'Neil","Analytics Consultant","Parks Research",2012,"BSc Economics","Isle University",["R","SAS","SPSS"],"Demand Survey","Research Fellowship"),
    ("Samir Das","Support Specialist","Fairway Audio",2020,"BA Music","West College",["Zendesk","Jira","Confluence"],"Help Library","Customer Champion"),
    ("Ravi K. Nath","Solutions Architect","Alpine Light",2011,"MTech Networks","Silver Academy",["BGP","OSPF","IPv6"],"Fiber Ring","Network Design Prize"),
    ("Lin Tran","Product Designer","Arcade Health",2021,"BFA Design","Studio School",["Figma","Sketch","InVision"],"Triage Flow","Patient Choice Award"),
    ("Emma Brooks","GIS Analyst","River Survey",2010,"MSc Geography","Forest College",["QGIS","GDAL","PostGIS"],"Flood Atlas","Mapping Award"),
]


def profile(i):
    name,role,company,year,degree,school,skills,project,award=PEOPLE[i]
    email=f"qa+{i}@example.org"
    phone=f"+44 20 7946 00{i:02}"
    contacts=[name,email,phone]
    if i==7:
        contacts.pop()
    dates=f"Mar {year} - Nov {year+2}"
    work=[f"{role} | {company} | {dates}"]
    if i%4==1:
        work=[f"{company} | {role}",dates]
    if i%4==2:
        work=[dates,role+" at "+company]
    if i%4==3:
        work=[role,company,dates]
    lines=[name," | ".join(contacts[1:]),"Summary","Individual contributor with client-facing responsibilities.",
           ["Skills","Tools & Technologies","Technical skills","Tech stack"][i%4],
           [", "," / ","; "," | "][i%4].join(skills),
           ["Work experience","Employment","Experience"][i%3],*work,
           "- Coordinated the first regional pilot","Education",degree+" | "+school,
           "Projects",project,"- Prepared a field trial","Achievements",award]
    if i==4:
        lines[5]+=", "+skills[0]
    if i==8:
        lines[0]="Name: "+name
    if i==10:
        lines[5]="Tools: "+lines[5]
    if i==11:
        lines[7:10]=[f"{role}, {company} ({dates})"]
    expected={"Contact":contacts,"Skill":skills,"Experience":[f"{role}|{company}|{year}-03|{year+2}-11"],
              "Education":[degree+"|"+school],"Project":[project],"Achievement":[award]}
    return lines,expected


# Gold relevance is the corresponding story, assigned before ranking.
STORIES = [
 ("Inclusion","I fixed keyboard traps in a booking flow and tested it with a screen reader.",[
 "Give an example of accessible interaction design.","How did you improve keyboard navigation?","How did you check usability for blind customers?","What did you change in the booking journey?"]),
 ("Power","I extended sensor battery life by putting the microcontroller to sleep between readings.",[
 "How did you lower energy consumption?","Tell me about a low-power device.","What helped the sensor last longer?","Describe firmware sleep scheduling."]),
 ("Language","I translated error messages and adapted page layouts for Arabic and Hebrew.",[
 "Tell me about product localization.","How did you support right-to-left scripts?","What did you do to internationalize your product?","Which interfaces did you adapt for Hebrew?"]),
 ("Privacy","I masked customer identifiers in logs and automated deletion after thirty days.",[
 "How did you enforce data retention?","How did you protect personal information?","Describe anonymizing log output.","What happened to old log entries?"]),
 ("Mapping","I used satellite imagery to map flooded roads for emergency services.",[
 "How have you applied remote sensing?","Tell me about supporting a disaster response.","How did you locate impassable roads?","What did you do with satellite images?"]),
 ("Procurement","I negotiated renewal terms for a software license with our vendor.",[
 "How did you handle supplier negotiations?","Describe renewing a contract.","How have you worked with a software vendor?","Give an example of purchasing work."]),
 ("Offline","I implemented a local queue so delivery drivers could record orders without connectivity.",[
 "What happens when the internet drops?","Describe offline-first development.","How did drivers capture orders in dead zones?","How have you used store and forward?"]),
 ("Research","I interviewed nurses about triage and made a clickable prototype to test their workflow.",[
 "Describe qualitative user research.","How did you learn what clinicians needed?","Give an example of prototyping.","What did the nurses help you understand?"]),
 ("Build","I sped up Android builds by sharing compiled artifacts between Gradle tasks.",[
 "How did you shorten compilation times?","What did you change in Gradle?","Describe optimizing a mobile build.","How have you reused intermediate outputs?"]),
 ("Inventory","I reconciled stock counts against warehouse scans and traced missing cartons.",[
 "Describe resolving inventory discrepancies.","What did you do about lost boxes?","How did you validate warehouse quantities?","How did you investigate stock shrinkage?"]),
]
NEGATIVES=["What is your visa status?","How many years have you used COBOL?","Do you speak French?","Which payroll system did you install?","Are you a licensed electrician?","Have you performed surgery?","What is your expected salary?","What is your availability next week?","What patent numbers do you hold?","Have you ever operated an aircraft?"]
