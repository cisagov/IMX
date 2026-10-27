"""Build and import legacy STIX 1 packages from IMX report dictionaries.

The public methods create indicators and observables, manage document metadata,
read existing packages, and serialize the result. Parsing helpers and mutable
builder state are private; fields on the STIX/CybOX library objects retain their
library-defined names.
"""

import json
import os
import sys
import time
from collections.abc import Callable
from datetime import datetime
from typing import Any

import cybox.common.hashes
import cybox.core
import cybox.helper
import cybox.objects.address_object
import cybox.objects.domain_name_object
import cybox.objects.email_message_object
import cybox.objects.file_object
import cybox.objects.http_session_object
import cybox.objects.link_object
import cybox.objects.mutex_object
import cybox.objects.network_connection_object
import cybox.objects.port_object
import cybox.objects.socket_address_object
import cybox.objects.uri_object
import cybox.objects.win_registry_key_object
import stix
import stix.common
import stix.common.kill_chains
import stix.core
import stix.core.ttps
import stix.data_marking
import stix.extensions.identity.ciq_identity_3_0
import stix.extensions.marking.simple_marking
import stix.extensions.marking.terms_of_use_marking
import stix.extensions.marking.tlp
import stix.indicator
import stix.indicator.indicator
import stix.indicator.sightings
from cybox.common import Metadata, ToolInformation, ToolInformationList
from mixbox.entities import Entity
from mixbox.idgen import set_id_namespace
from mixbox.namespaces import Namespace
from stix.common.information_source import ContributingSources, InformationSource
from stix.common.vocabs import VocabString
from stix.extensions.marking.ais import add_ais_marking
from stix.ttp import TTP, Behavior
from stix.ttp.attack_pattern import AttackPattern

__version__ = os.getenv("VERSION")
__revised__ = "4/28/2021"


# Standard Dictionary key parameters
_WHICH_KEY = "which"  # Generic key to find WHICH_VALUE type
_RELATED_KEY = "related"  # Copied_By, Copied_From, Created...

MAIN_WHICH_VALUE = "main"  # Value for which key
_MAIN_DOCID_KEY = "docid"  # Main attribute
_MAIN_PRODUCED_KEY = "produced"  # Main attribute
_MAIN_TITLE_KEY = "doctitle"  # Main attribute
_MAIN_INTENT_KEY = "intent"  # Main attribute
_MAIN_OVERVIEW_KEY = "overview"  # Main attribute
_MAIN_TLP_KEY = "tlp"  # Main attribute
_MAIN_FOUO_KEY = "fouo"  # Main attribute
_MAIN_PATTERNS_KEY = "patterns"  # Main attribute
_MAIN_CONSENT_KEY = "consent"  # ais attribute
_MAIN_NAME_KEY = "org_name"  # ais attribute
_MAIN_PROP_KEY = "proprietary"  # ais attribute
_MAIN_CTRY_KEY = "org_country"  # ais attribute
_MAIN_ADMIN_KEY = "org_admin"  # ais attribute
_MAIN_SECTOR_KEY = "org_sector"  # ais attribute
_MAIN_SOURCE_KEY = "org_source"  # ais attribute

FQDN_WHICH_VALUE = "fqdn"  # Value for which key
_FQDN_VALUE_KEY = "fqdn"  # Value for which key

FILE_WHICH_VALUE = "file"  # Value for which key
_FILE_NAME_KEY = "filename"  # File attribute
_FILE_PATH_KEY = "path"  # File attribute
_FILE_SIZE_KEY = "size"  # File attribute
_FILE_MD5_KEY = "md5"  # File attribute
_FILE_SHA1_KEY = "sha1"  # File attribute
_FILE_SHA256_KEY = "sha256"  # File attribute
_FILE_SHA512_KEY = "sha512"  # File attribute
_FILE_SSDEEP_KEY = "ssdeep"  # File attribute

EMAIL_WHICH_VALUE = "email"  # Value for which key
_EMAIL_FROM_KEY = "sfrom"  # Email attribute
_EMAIL_SPOOFED_KEY = "sspoofed"  # Email attribute
_EMAIL_SUBJECT_KEY = "subject"  # Email attribute
_EMAIL_MSGID_KEY = "msgid"  # Email attribute
_EMAIL_XMAILER_KEY = "xmailer"  # Email attribute
_EMAIL_ATTACH_KEY = "attachments"  # Email attribute
_EMAIL_LINKS_KEY = "links"  # Email attribute

IPV4_WHICH_VALUE = "ipv4"  # Value for which key
_IPV4_IP_KEY = "ip"  # IPv4 attribute
_IP_SPOOFED_KEY = "spoofed"  # Shared IPv4/IPv6 attribute

IPV6_WHICH_VALUE = "ipv6"  # Value for which key
_IPV6_IP_KEY = "ipv6"  # IPv6 attribute

LINK_WHICH_VALUE = "link"  # Value for which key
_LINK_URL_KEY = "url"  # Link attribute
_LINK_NAME_KEY = "name"  # Link attribute

MUTEX_WHICH_VALUE = "mutex"  # Value for which key
_MUTEX_VALUE_KEY = "mutex"  # Mutex attribute

NETCON_WHICH_VALUE = "netcon"  # Value for which key
_NETCON_SOURCE_KEY = "source"  # Netcon attribute
_NETCON_SSPOOFED_KEY = "sspoofed"  # Netcon attribute
_NETCON_SPORT_KEY = "sport"  # Netcon attribute
_NETCON_SPROTO_KEY = "sproto"  # Netcon attribute
_NETCON_DEST_KEY = "destination"  # Netcon attribute
_NETCON_DSPOOFED_KEY = "dspoofed"  # Netcon attribute
_NETCON_DPORT_KEY = "dport"  # Netcon attribute
_NETCON_DPROTO_KEY = "dproto"  # Netcon attribute
_NETCON_SPOOFED_TRUE = "1"  # Netcon attribute SPOOFED is True
_NETCON_SPOOFED_FALSE = "0"  # Netcon attribute SPOOFED is False

REG_WHICH_VALUE = "registry"  # Value for which key
_REG_HIVE_KEY = "hive"  # Registry attribute
_REG_KEY_KEY = "key"  # Registry attribute
_REG_NAME_KEY = "name"  # Registry attribute
_REG_DATA_KEY = "data"  # Registry attribute

URL_WHICH_VALUE = "url"  # Value for which key
_URL_VALUE_KEY = "url"  # URL attribute

UA_WHICH_VALUE = "ua"  # Value for which key
_UA_VALUE_KEY = "useragent"  # UserAgent attribute

IND_WHICH_VALUE = "indicator"  # Value for which indicator
_IND_DESC_KEY = "desc"  # Indicator description
_IND_TYPE_KEY = "type"  # Indicator type (C2, Exfiltration, ...)
_IND_TLP_KEY = "tlp"  # Indicator tlp (WHITE, GREEN, AMBER, RED)
_IND_FOUO_KEY = "fouo"  # Indicator fouo (True, False)
_IND_SIGHTED_KEY = "sighted"  # Indicator sighted YYYY-MM-DD[THH:MM:SS]
_IND_PHASE_KEY = "phase"  # Indicator (Delivery, Installation, ...)


class STIXHelper:
    def __init__(self, stix_type):
        """
        Constructor for class
        Forms a skeletal stix package
        @param stix_type - The type of STIX: xml or ais
        """
        self._debug = False  # MKPMKP
        self._version = os.getenv("VERSION")

        # Change all id attributes from example to CISA
        cisa_ns = Namespace("https://www.us-cert.gov/nccic", "CISA")
        set_id_namespace(cisa_ns)

        datestamp = time.strftime("%Y-%m-%dT%H:%M:%S")
        self._stix_package = stix.core.STIXPackage(timestamp=datestamp)
        self._stix_header = stix.core.STIXHeader()
        self._stix_package.stix_header = self._stix_header

        # MKPISSUE Benign and Compromised not valid (causes exception)
        self._indicator_types = [
            "Malicious E-mail",
            "IP Watchlist",
            "Domain Watchlist",
            "URL Watchlist",
            "Malware Artifacts",
            "C2",
            "Anonymization",
            "Exfiltration",
            "Host Characteristics",
            "File Hash Watchlist",
            "Benign",
            "Compromised",
        ]
        # Not set in GUI
        #'Compromised PKI Certificate', 'Login Name',
        #'IMEI Watchlist', 'IMSI Watchlist']

        # Fixed 20150619-02/20150619-04 MKP
        self._kill_chains = [
            [
                1,
                "Reconnaissance",
                "stix:KillChainPhase-af1016d6-a744-4ed7-ac91-00fe2272185a",
            ],
            [
                2,
                "Weaponization",
                "stix:KillChainPhase-445b4827-3cca-42bd-8421-f2e947133c16",
            ],
            [3, "Delivery", "stix:KillChainPhase-79a0e041-9d5f-49bb-ada4-8322622b162d"],
            [
                4,
                "Exploitation",
                "stix:KillChainPhase-f706e4e7-53d8-44ef-967f-81535c9db7d0",
            ],
            [
                5,
                "Installation",
                "stix:KillChainPhase-e1e4e3f7-be3b-4b39-b80a-a593cfd99a4f",
            ],
            [
                6,
                "Command and Control",
                "stix:KillChainPhase-d6dc32b9-2538-4951-8733-3cb9ef1daae2",
            ],
            [
                7,
                "Actions on Objectives",
                "stix:KillChainPhase-786ca8f9-2d9a-4213-b38e-399af4a2e5d6",
            ],
        ]

        self._patterns = [
            [
                1,
                "Initial Access",
                "CISA:KillChainPhase-d7dcc502-4084-4f94-bbbf-082628eeab1f",
            ],
            [
                2,
                "Execution",
                "CISA:KillChainPhase-09de39a7-fd05-4650-9216-4676008644b9",
            ],
            [
                3,
                "Persistence",
                "CISA:KillChainPhase-ae90bca2-ef95-4007-8518-bcbdfe9aca8f",
            ],
            [
                4,
                "Privilege Escalation",
                "CISA:KillChainPhase-c2044d94-6fcb-40a8-bc93-31e9a64b3b31",
            ],
            [
                5,
                "Defense Evasion",
                "CISA:KillChainPhase-26903764-b2d4-4e67-94b7-85bd4702cc4a",
            ],
            [
                6,
                "Credential Access",
                "CISA:KillChainPhase-fd05b7de-702b-494b-93f1-4317ee4f8a3e",
            ],
            [
                7,
                "Discovery",
                "CISA:KillChainPhase-fbd6dd2f-5c07-4089-908d-3931eb27dfed",
            ],
            [
                8,
                "Lateral Movement",
                "CISA:KillChainPhase-c90a5d62-9f66-4a41-adef-ffa6cb2d2f94",
            ],
            [
                9,
                "Collection",
                "CISA:KillChainPhase-b9ee5299-93a2-4580-a100-ae7752cdfa3f",
            ],
            [
                10,
                "Command and Control",
                "CISA:KillChainPhase-5740037d-87bd-4825-a174-722f4db359bc",
            ],
            [
                11,
                "Exfiltration",
                "CISA:KillChainPhase-0db0901a-007c-452f-833a-b73e772b0dd0",
            ],
            [12, "Impact", "CISA:KillChainPhase-d3aaef09-1a3a-4b12-8edc-fc4a68d7e3e7"],
        ]

        # Set up reference kill_chain (once only)
        ttps = stix.core.ttps.TTPs()
        self._stix_package.ttps = ttps

        if stix_type == "xml":
            self._stix_package.ttps.kill_chains.append(self._build_cyber_kill_chain())
            self._stix_package.ttps.kill_chains.append(self._build_attack_kill_chain())

    def get_root(self):
        """
        Return the package reference object
        """
        if self._debug:
            print("STIXHelper(200) entering get_root\n")
        return self._stix_package

    def get_stix_version(self):
        """
        Get the stix version
        @returns<string> stix version, e.g., "1.1.1.0"
        """
        if self._debug:
            print("STIXHelper(300) entering get_stix_version\n")
        return stix.__version__

    def get_cybox_version(self):
        """
        Get the cybox version
        @returns<string> cybox version, e.g., "2.1.0.4"
        """
        if self._debug:
            print("STIXHelper(400) entering get_cybox_version\n")
        return cybox.__version__

    def get_version(self):
        """
        Get the STIXHelper version
        @returns<string> STIXHelper version, e.g., "2.1.0.4"
        """
        if self._debug:
            print("STIXHelper(500) entering get_version\n")
        return self._version

    def get_kill_chain_info(self, guid):
        """
        Returns common name given the phase number
        @param guid<string> Phase e.g., 79a0e041-9d5f-49bb-ada4-8322622b162d
        @return tuple of (ordinality, short name, KillChainBlock id)
        """
        order = 0
        name = ""
        kc_id = ""
        for i in range(0, 6):
            if self._kill_chains[i][2] == guid:
                order = self._kill_chains[i][0]
                name = self._kill_chains[i][1]
                kc_id = "stix:KillChain-af3e707f-2fb9-49e5-8c37-14026ca0a5ff"
        return order, name, kc_id

    def _build_cyber_kill_chain(self):
        """
        Creates a stix:Kill_Chains reference block
        @returns chain<stix.common.kill_chains.kill_chain>
        """
        if self._debug:
            print("STIXHelper(600) entering kill_chains\n")

        phases = []
        for item in self._kill_chains:
            phases.append(stix.common.kill_chains.KillChainPhase(ordinality=item[0], phase_id=item[2], name=item[1]))

        chain = stix.common.kill_chains.KillChain(
            id_="stix:KillChain-af3e707f-2fb9-49e5-8c37-14026ca0a5ff",
            name="LM Cyber Kill Chain",
        )
        chain.kill_chain_phases = phases
        chain.number_of_phases = 7
        chain.definer = "LMCO"
        chain.reference = "https://www.lockheedmartin.com/content/dam/lockheed/data/corporate/documents/LM-White-Paper-Intel-Driven-Defense.pdf"
        return chain

    def _build_attack_kill_chain(self):
        """
        Creates a CISA:Kill_Chains ATT&CK reference block
        @todo Can't find how to add definer, number_of_phases, reference
        @returns chain<stix.common.kill_chains.KillChain>
        """
        if self._debug:
            print("STIXHelper(601) entering Patterns\n")

        phases = []
        for item in self._patterns:
            phases.append(stix.common.kill_chains.KillChainPhase(ordinality=item[0], phase_id=item[2], name=item[1]))

        chain = stix.common.kill_chains.KillChain(
            id_="CISA:KillChain-968782b1-64f0-4eab-8f85-ddf63cf0afbe",
            name="ATT&CK Tactics",
        )
        chain.kill_chain_phases = phases
        chain.number_of_phases = 12
        chain.definer = "MITRE"
        chain.reference = "https://attack.mitre.org/tactics/enterprise/"
        return chain

    def to_xml(self):
        """
        Return the current STIX object as xml
        @return<string> STIX xml
        """
        if self._debug:
            print("STIXHelper(700) entering to_xml()\n")

        return self._stix_package.to_xml(pretty=True, encoding=None, include_schemalocs=True)

    def gather(self, node=None):
        """
        Returns children from a node
        @param node<stix.indicator or cybox.objects>
        @return list of children
        """
        if self._debug:
            print("STIXHelper(900) Entering, node=", type(node))
            print("STIXHelper(1000) Entering, node=", dir(node))

        rtn = []
        if node is None:
            for ind in self._stix_package.indicators:
                rtn.append(ind)
        elif "stix.indicator.indicator.Indicator" in str(node.__class__):
            if hasattr(node, "observable"):
                if hasattr(node.observable, "object_"):
                    if hasattr(node.observable.object_, "properties"):
                        rtn.append(node.observable.object_.properties)
        elif "cybox.objects." in str(node.__class__):
            rtn.append(node)

        if self._debug:
            print("STIXHelper(1100) Exiting, len=", len(rtn))
        return rtn

    def _dump(self, indent, parent=None):
        """
        Display a dump of the current stix object
        @param index<int> Initially should be zero, control display indentation
        @param parent<stix obj> Initially should be None
        """
        if self._debug:
            print("STIXHelper(1200) Entering, indent=", indent, " parent=", type(parent))

        top = False
        if parent is None:
            parent = self._stix_package.indicators
            top = True
            print("Main:   ", self.get_main())

        for ind in parent:
            # self.show_dictionary("top", ind.to_dict())
            the_dict = self.get_attributes(ind)
            ind_dict = {}
            obs_dict = {}
            for i in the_dict:
                if i in ["desc", "type", "tlp", "fouo", "sighted", "phase"]:
                    ind_dict[i] = the_dict[i]
                else:
                    obs_dict[i] = the_dict[i]
            spaces = "    " * indent
            if ind_dict != {}:
                print(spaces + "Ind: ", ind_dict)
            print(spaces + "Obs: ", obs_dict)

            if top:
                offset = ind
                if hasattr(offset, "observable"):
                    offset = offset.observable
                if hasattr(offset, "object_"):
                    offset = offset.object_
                if hasattr(offset, "related_objects"):
                    offset = offset.related_objects
                self._dump(indent + 1, offset)
            else:
                offset = ind
                if hasattr(offset, "related_objects"):
                    offset = offset.related_objects
                    self._dump(indent + 1, offset)

    def set_main(self, win_vars, stix_type):
        """
        Handle all attributes from the main GUI page (relates to stix_header)
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  which, produced, tlp, docid, overview, fouo, doctitle,
                      composite, intent
        @param stix_type - String, type of STIX: xml or ais
        """
        tlp_set = ["RED", "WHITE", "GREEN", "AMBER"]
        con_set = ["EVERYONE", "NONE", "USG"]
        pro_set = ["false", "true"]
        sec_set = [
            "Government Facilities Sector",
            "Chemical Sector",
            "Commercial Facilities Sector",
            "Communications Sector",
            "Critical Manufacturing Sector",
            "Dams Sector",
            "Defense Industrial Base Sector",
            "Emergency Services Sector",
            "Energy Sector",
            "Financial Services Sector",
            "Food and Agriculture Sector",
            "Government Facilities Sector",
            "Healthcare and Public Health Sector",
            "Information Technology Sector",
            "Nuclear Reactors, Materials, and Waste Sector",
            "Transportation Systems Sector",
            "Water and Wastewater Systems Sector",
        ]
        if self._debug:
            print("STIXHelper(1300) set_main: win_vars=", win_vars, "\n")

        if _MAIN_DOCID_KEY in win_vars:
            self._stix_package.id_ = win_vars[_MAIN_DOCID_KEY]
        if _MAIN_TITLE_KEY in win_vars:
            self._stix_header.title = win_vars[_MAIN_TITLE_KEY]
        if _MAIN_OVERVIEW_KEY in win_vars:
            self._stix_header.description = win_vars[_MAIN_OVERVIEW_KEY]
        ###################MKPATTACK#####################
        if _MAIN_PATTERNS_KEY in win_vars:
            for item in win_vars[_MAIN_PATTERNS_KEY]:
                ttp = TTP()
                ap = AttackPattern(title=item)
                ttp.behavior = Behavior()
                ttp.behavior.add_attack_pattern(ap)
                self._stix_package.add_ttp(ttp)
        ###################MKPATTACK#####################

        if _MAIN_INTENT_KEY in win_vars:
            self._stix_header.package_intents = win_vars[_MAIN_INTENT_KEY]
        do_tlp = False
        if _MAIN_TLP_KEY in win_vars:
            if win_vars[_MAIN_TLP_KEY] != "" and win_vars[_MAIN_TLP_KEY] is not None:
                do_tlp = True
        if _MAIN_PRODUCED_KEY in win_vars:
            # Fixed 20150611-02
            the_time = win_vars[_MAIN_PRODUCED_KEY]
            if the_time.strip() != "":
                self._stix_header.information_source = stix.common.InformationSource()
                self._stix_header.information_source.time = cybox.common.Time()
                self._stix_header.information_source.time.produced_time = the_time
            marking_specification = stix.data_marking.MarkingSpecification()
            marking_specification.controlled_structure = "//node() | //@*"

            if stix_type == "ais":
                consent = "EVERYONE"
                org_name = "CISA"
                org_prop = True
                org_country = "US"
                org_admin = "US-DC"
                org_sector = "Government Facilities Sector"
                tlp = "RED"
                if do_tlp:
                    if win_vars[_MAIN_TLP_KEY] in tlp_set:
                        tlp = win_vars[_MAIN_TLP_KEY]
                if _MAIN_CONSENT_KEY in win_vars:
                    if win_vars[_MAIN_CONSENT_KEY] in con_set:
                        consent = win_vars[_MAIN_CONSENT_KEY]
                if _MAIN_NAME_KEY in win_vars:
                    org_name = win_vars[_MAIN_NAME_KEY]
                if _MAIN_PROP_KEY in win_vars:
                    if win_vars[_MAIN_PROP_KEY] in pro_set:
                        if win_vars[_MAIN_PROP_KEY] == "true":
                            org_prop = True
                        else:
                            org_prop = False
                if _MAIN_CTRY_KEY in win_vars:
                    org_country = win_vars[_MAIN_CTRY_KEY]
                if _MAIN_ADMIN_KEY in win_vars:
                    org_admin = win_vars[_MAIN_ADMIN_KEY]
                if _MAIN_SECTOR_KEY in win_vars:
                    if win_vars[_MAIN_SECTOR_KEY] in sec_set:
                        org_sector = win_vars[_MAIN_SECTOR_KEY]
                try:
                    add_ais_marking(
                        self._stix_package,
                        org_prop,
                        consent,
                        tlp.upper(),
                        country_name_code=org_country,
                        country_name_code_type="ISO 3166-1 alpha-2",
                        admin_area_name_code=org_admin,
                        admin_area_name_code_type="ISO 3166-2",
                        organisation_name=org_name,
                        industry_type=[org_sector],
                    )
                except ValueError as e:
                    raise ValueError(f"Caught error: {e}")

                # Build the Tools tag with the Org Name as the value
                meta = Metadata()
                meta.value = org_name

                datetime_obj = datetime.now()
                the_date = (str(datetime_obj)).replace(" ", "T")
                the_date = the_date[:-7] + "Z"
                tool = ToolInformation()

                tool.metadata.append(meta)
                info_source = InformationSource()
                info_source.tools = ToolInformationList(tool)

                contributing_sources = ContributingSources()
                contributing_sources.source.append(info_source)

                self._stix_header.information_source.contributing_sources = contributing_sources
            else:
                if do_tlp:
                    tlp = stix.extensions.marking.tlp.TLPMarkingStructure()
                    tlp.color = win_vars[_MAIN_TLP_KEY]

                terms_of_use = _get_tlp(tlp.color)
                simple = stix.extensions.marking.terms_of_use_marking.TermsOfUseMarkingStructure(terms_of_use)
                marking_specification.marking_structures.append(simple)
                marking_specification.marking_structures.append(tlp)

                do_fouo = False
                if _MAIN_FOUO_KEY in win_vars:
                    if win_vars[_MAIN_FOUO_KEY] == "1" or win_vars[_MAIN_FOUO_KEY] is True:
                        do_fouo = True
                if do_fouo:
                    warn = _get_fouo()
                    simple = stix.extensions.marking.terms_of_use_marking.TermsOfUseMarkingStructure(warn)
                    marking_specification.marking_structures.append(simple)

                if do_tlp or do_fouo:
                    handling = stix.data_marking.Marking()
                    handling.add_marking(marking_specification)
                    self._stix_header.handling = handling

    def get_main(self):
        """Return the package header as IMX report attributes."""
        if self._debug:
            print("STIXHelper(1400) get_main: Entering")

        rtn = {}
        rtn[_WHICH_KEY] = MAIN_WHICH_VALUE
        rtn[_MAIN_DOCID_KEY] = self._stix_package.id_

        if self._stix_package.stix_header is not None:
            hdr_dict = self._stix_package.stix_header.to_dict()
            if "information_source" in hdr_dict:
                if "time" in hdr_dict["information_source"]:
                    if "produced_time" in hdr_dict["information_source"]["time"]:
                        rtn[_MAIN_PRODUCED_KEY] = hdr_dict["information_source"]["time"]["produced_time"]
            if "title" in hdr_dict:
                rtn[_MAIN_TITLE_KEY] = hdr_dict["title"]
            if "description" in hdr_dict:
                rtn[_MAIN_OVERVIEW_KEY] = hdr_dict["description"]
            for item in self._stix_package.stix_header.package_intents:
                if "Indicator" in str(item) or "Character" in str(item):
                    rtn[_MAIN_INTENT_KEY] = str(item)
            if hasattr(self._stix_package.stix_header.handling, "markings"):
                for marking_spec in self._stix_package.stix_header.handling.markings:
                    for marking in marking_spec.marking_structures:
                        if hasattr(marking, "color"):
                            rtn[_MAIN_TLP_KEY] = marking.color
                        elif hasattr(marking, "terms_of_use"):
                            if "FOUO" in marking.terms_of_use:
                                rtn[_MAIN_FOUO_KEY] = True
        return rtn

    def _show_object(self, label, node):
        """
        Debugging aid
        @param label<string> Display title
        @param node
        """
        print("==========" + label + "===============")
        the_dict = node.to_dict()
        print(json.dumps(the_dict, indent=1))
        print("=======================================")

    def _show_dictionary(self, label, the_dict):
        """
        Debugging aid
        @param label<string> Display title
        """
        print("==========" + label + "===============")
        print(json.dumps(the_dict, indent=1))
        print("=======================================")

    def _extract(self, thekey, the_dict):
        """
        Get value associated with key from dictionary
        The dictionary encoding can vary
        @param thekey The key of the value to extract
        @param the_dict The dictionary to extract value from
        @return the value associated with key
        """
        rtn = ""
        if type(the_dict) is dict:
            if thekey in the_dict:
                rtn = the_dict[thekey]
                if type(rtn) is dict:
                    if "value" in rtn:
                        rtn = rtn["value"]
            elif "custom_properties" in the_dict:
                proplist = the_dict["custom_properties"]
                for item in proplist:
                    if "name" in item and "value" in item:
                        rtn = item["value"]
                        break
        return rtn

    @staticmethod
    def _find_items(value, key):
        """Yield matching values from nested CybOX property dictionaries."""
        if isinstance(value, dict):
            for name, item in value.items():
                if name == key:
                    yield item
                else:
                    yield from STIXHelper._find_items(item, key)
        elif isinstance(value, list):
            for item in value:
                yield from STIXHelper._find_items(item, key)

    def get_attributes(self, parent: Entity | None) -> dict[str, Any]:
        """Read report attributes from a STIX indicator or supported CybOX object.

        Exact object classes are used deliberately: derived CybOX types can have
        different report fields even when they share a library base class.
        """
        if parent is None:
            print("get_attributes: parent is null")
            return {}

        properties = parent.to_dict()
        if self._debug:
            self._show_dictionary("get_attributes", properties)

        if type(parent) is stix.indicator.indicator.Indicator:
            attributes = self._get_indicator({_WHICH_KEY: IND_WHICH_VALUE}, parent)
        else:
            handlers: dict[type, Callable[[dict[str, Any]], dict[str, Any]]] = {
                cybox.objects.file_object.File: self._get_file_attributes,
                cybox.objects.email_message_object.EmailMessage: self._get_email_attributes,
                cybox.objects.uri_object.URI: self._get_url_attributes,
                cybox.objects.link_object.Link: self._get_link_attributes,
                cybox.objects.domain_name_object.DomainName: self._get_domain_attributes,
                cybox.objects.address_object.Address: self._get_address_attributes,
                cybox.objects.mutex_object.Mutex: self._get_mutex_attributes,
                cybox.objects.win_registry_key_object.WinRegistryKey: self._get_registry_attributes,
                cybox.objects.network_connection_object.NetworkConnection: self._get_network_attributes,
                cybox.objects.http_session_object.HTTPSession: self._get_user_agent_attributes,
            }
            handler = handlers.get(type(parent))
            attributes = handler(properties) if handler else {}

        if "id" in properties:
            identifier = properties["id"]
            prefix, separator, local_id = identifier.partition(":")
            attributes["id"] = local_id if prefix and separator else identifier

        if self._debug:
            self._show_dictionary("get_attributes result", attributes)
        return attributes

    def _read_fields(self, properties: dict[str, Any], fields: dict[str, str]) -> dict[str, Any]:
        """Read nonempty report fields using the legacy property extraction rules."""
        attributes = {}
        for property_name, attribute_name in fields.items():
            value = self._extract(property_name, properties)
            if value != "":
                attributes[attribute_name] = value
        return attributes

    def _get_file_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: FILE_WHICH_VALUE}
        attributes.update(
            self._read_fields(
                properties,
                {"file_name": _FILE_NAME_KEY, "file_path": _FILE_PATH_KEY, "size_in_bytes": _FILE_SIZE_KEY},
            )
        )
        for item in properties.get("hashes", []):
            hash_type = self._extract("type", item).lower()
            hash_value = self._extract("simple_hash_value", item)
            if hash_value == "":
                hash_value = self._extract("fuzzy_hash_value", item)
            if hash_value != "":
                attributes[hash_type] = hash_value
        return attributes

    def _get_email_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: EMAIL_WHICH_VALUE}
        if "header" in properties:
            header = properties["header"]
            attributes.update(
                self._read_fields(
                    header,
                    {"subject": _EMAIL_SUBJECT_KEY, "x_mailer": _EMAIL_XMAILER_KEY, "message_id": _EMAIL_MSGID_KEY},
                )
            )
            if "from" in header:
                sender = header["from"]
                if "address_value" in sender:
                    attributes[_EMAIL_FROM_KEY] = self._extract("address_value", sender)
                spoofed = self._extract("is_spoofed", sender)
                if spoofed == "true" or spoofed is True:
                    attributes[_EMAIL_SPOOFED_KEY] = True

        for property_name, attribute_name in (("attachments", _EMAIL_ATTACH_KEY), ("links", _EMAIL_LINKS_KEY)):
            references = [
                item["object_reference"] for item in properties.get(property_name, []) if "object_reference" in item
            ]
            if references:
                attributes[attribute_name] = references
        return attributes

    @staticmethod
    def _read_value(properties: dict[str, Any]) -> Any:
        """Unwrap a CybOX value while preserving its original scalar type."""
        value = properties["value"]
        return value.get("value", value) if isinstance(value, dict) else value

    def _get_url_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: URL_WHICH_VALUE}
        if "value" in properties:
            attributes[_URL_VALUE_KEY] = self._read_value(properties)
        return attributes

    def _get_link_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: LINK_WHICH_VALUE}
        if "value" in properties:
            attributes[_LINK_URL_KEY] = self._read_value(properties)
        attributes.update(self._read_fields(properties, {"url_label": _LINK_NAME_KEY}))
        return attributes

    def _get_domain_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: FQDN_WHICH_VALUE}
        if "value" in properties:
            attributes[_FQDN_VALUE_KEY] = self._read_value(properties)
        return attributes

    def _get_address_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        # Preserve the report format's existing address classification on import.
        attributes: dict[str, Any] = {_WHICH_KEY: IPV4_WHICH_VALUE}
        attributes.update(self._read_fields(properties, {"address_value": _IPV4_IP_KEY}))
        spoofed = self._extract("is_spoofed", properties)
        attributes[_IP_SPOOFED_KEY] = spoofed == "true" or spoofed is True
        return attributes

    def _get_mutex_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        return {_WHICH_KEY: MUTEX_WHICH_VALUE, **self._read_fields(properties, {"name": _MUTEX_VALUE_KEY})}

    def _get_registry_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: REG_WHICH_VALUE}
        attributes.update(self._read_fields(properties, {"hive": _REG_HIVE_KEY, "key": _REG_KEY_KEY}))
        for item in properties.get("values", []):
            attributes.update(self._read_fields(item, {"name": _REG_NAME_KEY, "data": _REG_DATA_KEY}))
        return attributes

    def _get_socket_attributes(
        self,
        socket: dict[str, Any],
        address_key: str,
        spoofed_key: str,
        port_key: str,
        protocol_key: str,
    ) -> dict[str, Any]:
        """Read either endpoint of a network connection into its report fields."""
        attributes = {}
        if "ip_address" in socket:
            address = socket["ip_address"]
            if "address_value" in address:
                value = address["address_value"]
                attributes[address_key] = value.get("value", value) if isinstance(value, dict) else value
            spoofed = self._extract("is_spoofed", address)
            if spoofed == "true" or spoofed is True:
                attributes[spoofed_key] = True
        if "port" in socket:
            port = socket["port"]
            if "port_value" in port:
                value = port["port_value"]
                attributes[port_key] = value["value"] if isinstance(value, dict) else value
            if "layer4_protocol" in port:
                protocol = port["layer4_protocol"]
                attributes[protocol_key] = protocol.get("value", protocol) if isinstance(protocol, dict) else protocol
        return attributes

    def _get_network_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: NETCON_WHICH_VALUE}
        if "source_socket_address" in properties:
            attributes.update(
                self._get_socket_attributes(
                    properties["source_socket_address"],
                    _NETCON_SOURCE_KEY,
                    _NETCON_SSPOOFED_KEY,
                    _NETCON_SPORT_KEY,
                    _NETCON_SPROTO_KEY,
                )
            )
        if "destination_socket_address" in properties:
            attributes.update(
                self._get_socket_attributes(
                    properties["destination_socket_address"],
                    _NETCON_DEST_KEY,
                    _NETCON_DSPOOFED_KEY,
                    _NETCON_DPORT_KEY,
                    _NETCON_DPROTO_KEY,
                )
            )
        return attributes

    def _get_user_agent_attributes(self, properties: dict[str, Any]) -> dict[str, Any]:
        attributes: dict[str, Any] = {_WHICH_KEY: UA_WHICH_VALUE}
        for value in self._find_items(properties, "user_agent"):
            attributes[_UA_VALUE_KEY] = value["value"] if isinstance(value, dict) else value
        return attributes

    def import_stix(self, filename):
        """
        Takes a stix xml file and reads it in, assigns to internal stix object
        @param filename<string> filename and optional path of xml file
        @status<bool> True if successful; otherwise False
        """
        if self._debug:
            print("STIXHelper(2500) import_stix: filename=", filename, "\n")

        status = False
        if os.path.isfile(filename):
            try:
                self._stix_package = stix.core.stix_package.STIXPackage.from_xml(filename)
                # MKPMKP
                if self._debug:
                    print("STIXHelper(2501) import_stix:")
                    print(self._show_dictionary("DUMP", self._stix_package.to_dict()))
                docid = self._stix_package.id_

                if docid is None:
                    docid = filename

                if docid is not None:
                    if ":" in docid:
                        compound_name = docid.index(":")
                        if compound_name > 0:
                            docid = docid[compound_name + 1 :]
                            self._stix_package.id_ = docid
                status = True
            except (TypeError, ValueError):
                e = sys.exc_info()[0]
                if self._debug:
                    print("STIXHelper(3000): stix parse error on '" + filename + "'", e)
                raise
        else:
            print("STIXHelper(3100): filename '" + filename + "' was not found!")
        return status

    def create_fqdn(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable and subordinates to indicator
        FQDN is Fully Qualified Domain Name
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               keys:  fqdn, related
        @param parent<cybox.objects.*> Null if root level
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(3200) set_fqdn: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                parent.to_dict(),
                "\n",
            )
            print("STIXHelper(3210) set_fqdn: ", dir(parent))

        if stix_type == "xml":
            parent.title = "Malicious FQDN Indicator"

        node = cybox.objects.domain_name_object.DomainName()
        if _FQDN_VALUE_KEY in win_vars:
            node.value = win_vars[_FQDN_VALUE_KEY]
            node.value.condition = "Equals"
        node.type_ = "FQDN"
        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper::set_fqdn: FQDN")
        else:
            if self._debug:
                print("STIXHelper(3300) set_fqdn: SubFQDN")
                print("STIXHelper(3300) set_fqdn: SubFQDN ", win_vars)

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        return node

    def create_mutex(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  mutex, related
        @param parent<stix.core.stix_package.STIXPackage> attaches indicator to
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(4800) setMutex: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                parent.to_dict(),
                "\n",
            )
            print("STIXHelper(4810) setMutex: ", dir(parent))

        if stix_type == "xml":
            parent.title = "Malicious Mutex Indicator"

        node = cybox.objects.mutex_object.Mutex()
        if _MUTEX_VALUE_KEY in win_vars:
            node.name = win_vars[_MUTEX_VALUE_KEY]
            node.name.condition = "Equals"
        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper(4900) setMutex: Mutex")
        else:
            if self._debug:
                print("STIXHelper(5000) setMutex: subMutex")

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        return node

    def create_ipv4(self, win_vars, parent, guid, stix_type, update=False):
        """Create an IPv4 observable and attach it unless updating an existing one."""
        return self._create_ip_address(
            win_vars,
            parent,
            guid,
            stix_type,
            update,
            value_key=_IPV4_IP_KEY,
            category=cybox.objects.address_object.Address.CAT_IPV4,
            label="IPv4",
        )

    def create_ipv6(self, win_vars, parent, guid, stix_type, update=False):
        """Create an IPv6 observable and attach it unless updating an existing one."""
        return self._create_ip_address(
            win_vars,
            parent,
            guid,
            stix_type,
            update,
            value_key=_IPV6_IP_KEY,
            category=cybox.objects.address_object.Address.CAT_IPV6,
            label="IPv6",
        )

    def _create_ip_address(
        self,
        win_vars: dict[str, Any],
        parent: Any,
        guid: str,
        stix_type: str,
        update: bool,
        *,
        value_key: str,
        category: str,
        label: str,
    ) -> cybox.objects.address_object.Address:
        """Apply shared address, spoofing, and parent attachment rules."""
        if self._debug:
            print(f"STIXHelper create {label}: vars=", win_vars, " guid=", guid, " parent=", type(parent))

        if stix_type == "xml":
            parent.title = f"Malicious {label} Indicator"

        node = cybox.objects.address_object.Address()
        if value_key in win_vars:
            node.address_value = win_vars[value_key]
            node.address_value.condition = "Equals"
            node.category = category

        spoofed = win_vars.get(_IP_SPOOFED_KEY)
        node.is_spoofed = spoofed is True or spoofed == "1"
        if not update:
            if type(parent) is stix.indicator.indicator.Indicator:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                parent.add_observable(cybox.core.Observable(obj))
            if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        if self._debug:
            print(f"STIXHelper create {label}: node=", node.to_dict())
        return node

    def create_email(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  sfrom, sspoofed, subject, msgid, xmailer,
                      attachments, links, related
        @param parent<cybox.objects.*> Null if root level
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(3400) setEmail: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                "\n",
            )

        if stix_type == "xml":
            parent.title = "Malicious E-mail Indicator"

        node = cybox.objects.email_message_object.EmailMessage()
        node.header = cybox.objects.email_message_object.EmailHeader()
        if _EMAIL_FROM_KEY in win_vars and win_vars[_EMAIL_FROM_KEY] != "":
            node.header.from_ = win_vars[_EMAIL_FROM_KEY]
            node.header.from_.condition = "Equals"
        if _EMAIL_SPOOFED_KEY in win_vars and win_vars[_EMAIL_SPOOFED_KEY] != "":
            if node.from_ is not None:
                node.from_.is_spoofed = win_vars[_EMAIL_SPOOFED_KEY]
        if _EMAIL_MSGID_KEY in win_vars and win_vars[_EMAIL_MSGID_KEY] != "":
            node.message_id = win_vars[_EMAIL_MSGID_KEY]
            node.message_id.condition = "Equals"
        if _EMAIL_SUBJECT_KEY in win_vars and win_vars[_EMAIL_SUBJECT_KEY] != "":
            item = win_vars[_EMAIL_SUBJECT_KEY]
            node.header.subject = item
            node.header.subject.condition = "Equals"
        if _EMAIL_XMAILER_KEY in win_vars and win_vars[_EMAIL_XMAILER_KEY] != "":
            node.header.x_mailer = win_vars[_EMAIL_XMAILER_KEY]
            node.header.x_mailer.condition = "Equals"

        if _EMAIL_ATTACH_KEY in win_vars:
            # print("EMAIL_ATTACH: ",type(win_vars[EMAIL_ATTACH_KEY]))
            file_list = win_vars[_EMAIL_ATTACH_KEY]
            if len(file_list) > 0:
                node.attachments = cybox.objects.email_message_object.Attachments()
                for fn in file_list:
                    f = cybox.objects.file_object.File()
                    f.file_name = fn
                    f.file_name.condition = "Equals"
                    node.add_related(f, "Contains", inline=True)
                    node.attachments.append(fn)

        if _EMAIL_LINKS_KEY in win_vars and type(win_vars[_EMAIL_LINKS_KEY]) is list:
            # print("EMAIL LINKS")
            links_list = win_vars[_EMAIL_LINKS_KEY]
            if len(links_list) > 0:
                node.links = cybox.objects.email_message_object.Links()
                for link in links_list:
                    uri = cybox.objects.uri_object.URI(link, cybox.objects.uri_object.URI.TYPE_URL)
                    uri.value.condition = "Equals"
                    node.add_related(uri, "Contains", inline=True)
                    node.links.append(link)

        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper::setEmail: Email")
        else:
            if self._debug:
                print("STIXHelper::setEmail: SubEmail")

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        return node

    def create_file(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  filename, path, size, md5, sha1, sha256, sha512, ssdeep, related
        @param node<stix.indicator.indicator.Indicator> parent node
        @param parent<cybox.objects.*> Null if root level
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(3500) setFile: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                "\n",
            )

        if stix_type == "xml":
            parent.title = "Malicious File Indicator"

        node = cybox.objects.file_object.File()
        if _FILE_NAME_KEY in win_vars and win_vars[_FILE_NAME_KEY] != "":
            node.file_name = win_vars[_FILE_NAME_KEY]
            node.file_name.condition = "Equals"

        if _FILE_PATH_KEY in win_vars and win_vars[_FILE_PATH_KEY] != "":
            node.file_path = win_vars[_FILE_PATH_KEY]
            node.file_path.condition = "Equals"
        if _FILE_SIZE_KEY in win_vars and win_vars[_FILE_SIZE_KEY] != "":
            try:
                node.size = win_vars[_FILE_SIZE_KEY]
                node.size.condition = "Equals"
            except (TypeError, ValueError):
                print("setFile: bad filesize")

        # MKPMKP v1.1d ssdeep fix--------
        if _FILE_MD5_KEY in win_vars and win_vars[_FILE_MD5_KEY] != "":
            h = cybox.common.Hash()
            h.simple_hash_value = win_vars[_FILE_MD5_KEY]
            h.simple_hash_value.condition = "Equals"
            h.type_ = cybox.common.hashes.Hash.TYPE_MD5
            h.type_.condition = "Equals"
            node.add_hash(h)
        if _FILE_SHA1_KEY in win_vars and win_vars[_FILE_SHA1_KEY] != "":
            h = cybox.common.Hash()
            h.simple_hash_value = win_vars[_FILE_SHA1_KEY]
            h.simple_hash_value.condition = "Equals"
            h.type_ = cybox.common.hashes.Hash.TYPE_SHA1
            h.type_.condition = "Equals"
            node.add_hash(h)
        if _FILE_SHA256_KEY in win_vars and win_vars[_FILE_SHA256_KEY] != "":
            h = cybox.common.Hash()
            h.simple_hash_value = win_vars[_FILE_SHA256_KEY]
            h.simple_hash_value.condition = "Equals"
            h.type_ = cybox.common.hashes.Hash.TYPE_SHA256
            h.type_.condition = "Equals"
            node.add_hash(h)
        if _FILE_SHA512_KEY in win_vars and win_vars[_FILE_SHA512_KEY] != "":
            h = cybox.common.Hash()
            h.simple_hash_value = win_vars[_FILE_SHA512_KEY]
            h.simple_hash_value.condition = "Equals"
            h.type_ = cybox.common.hashes.Hash.TYPE_SHA512
            h.type_.condition = "Equals"
            node.add_hash(h)
        if _FILE_SSDEEP_KEY in win_vars and win_vars[_FILE_SSDEEP_KEY] != "":
            h = cybox.common.Hash()
            h.fuzzy_hash_value = win_vars[_FILE_SSDEEP_KEY]
            h.fuzzy_hash_value.condition = "Equals"
            h.type_ = cybox.common.hashes.Hash.TYPE_SSDEEP
            h.type_.condition = "Equals"
            node.add_hash(h)
        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper::setFile: File")
        else:
            if self._debug:
                print("STIXHelper(3600) setFile: SubFile")

            if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
                if not update:
                    parent.add_related(node, win_vars[_RELATED_KEY], inline=True)
        return node

    def create_link(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  url, name, related
        @param parent<stix.core.stix_package.STIXPackage> attaches indicator to
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(4100) setLink: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                "\n",
            )

        if stix_type == "xml":
            parent.title = "Malicious Link Indicator"

        node = cybox.objects.link_object.Link()
        # Below is okay, now wrap in cybox:Properties
        if _LINK_URL_KEY in win_vars:
            node.value = win_vars[_LINK_URL_KEY]
            node.value.condition = "Equals"
            node.type_ = cybox.objects.uri_object.URI.TYPE_URL
        if _LINK_NAME_KEY in win_vars:
            node.url_label = win_vars[_LINK_NAME_KEY]
            node.url_label.condition = "Equals"
            node.type_ = cybox.objects.uri_object.URI.TYPE_URL

        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper(4200) setLink: Link")
        else:
            if self._debug:
                print("STIXHelper(4300) setLink: subLink")

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        return node

    def create_url(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  url, related
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(4500) setUrl: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                "\n",
            )

        if stix_type == "xml":
            parent.title = "Malicious URL Indicator"

        node = cybox.objects.uri_object.URI()

        if _URL_VALUE_KEY in win_vars:
            node.value = win_vars[_URL_VALUE_KEY]
            node.value.condition = "Equals"
            node.type_ = cybox.objects.uri_object.URI.TYPE_URL
        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper(4600) setUrl: Url")
        else:
            if self._debug:
                print("STIXHelper(4700) setUrl: subUrl")

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        return node

    def create_netcon(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  source, sspoofed, sport, sproto, destination, dport, dproto
        @param parent<stix.core.stix_package.STIXPackage> attaches indicator to
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(5100) setNetcon: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                "\n",
            )

        node = cybox.objects.network_connection_object.NetworkConnection()
        if parent.__class__ == stix.indicator.indicator.Indicator:
            if stix_type == "xml":
                parent.title = "Malicious Network Connection Indicator"

            if not update:
                parent.add_observable(node)
            if self._debug:
                print("STIXHelper(5200) setNetcon: Netcon")
        else:
            if self._debug:
                print("STIXHelper(5300) setNetcon: subNetcon")

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        src_addr = cybox.objects.socket_address_object.SocketAddress()
        dst_addr = cybox.objects.socket_address_object.SocketAddress()

        # Source
        src_ip = cybox.objects.address_object.Address()
        if _NETCON_SPORT_KEY in win_vars or _NETCON_SPROTO_KEY in win_vars:
            sport = cybox.objects.port_object.Port()
            if _NETCON_SPORT_KEY in win_vars and win_vars[_NETCON_SPORT_KEY] != "":
                sport.port_value = win_vars[_NETCON_SPORT_KEY]
                sport.port_value.condition = "Equals"
            if _NETCON_SPROTO_KEY in win_vars and win_vars[_NETCON_SPROTO_KEY] != "":
                sport.layer4_protocol = win_vars[_NETCON_SPROTO_KEY]
                sport.layer4_protocol.condition = "Equals"
            src_addr.port = sport
        if _NETCON_SOURCE_KEY in win_vars and win_vars[_NETCON_SOURCE_KEY] != "":
            src_ip.category = "ipv4-addr"
            src_ip.is_source = True
            src_ip.address_value = win_vars[_NETCON_SOURCE_KEY]
            src_ip.address_value.condition = "Equals"
        if _NETCON_SSPOOFED_KEY in win_vars:
            if (win_vars[_NETCON_SSPOOFED_KEY] is True) or (win_vars[_NETCON_SSPOOFED_KEY] == "1"):
                src_ip.is_spoofed = True
            else:
                src_ip.is_spoofed = False
        src_addr.ip_address = src_ip

        # Destination
        dst_ip = cybox.objects.address_object.Address()
        if _NETCON_DPORT_KEY in win_vars or _NETCON_DPROTO_KEY in win_vars:
            dport = cybox.objects.port_object.Port()
            if _NETCON_DPORT_KEY in win_vars and win_vars[_NETCON_DPORT_KEY] != "":
                dport.port_value = win_vars[_NETCON_DPORT_KEY]
                dport.port_value.condition = "Equals"
            if _NETCON_DPROTO_KEY in win_vars and win_vars[_NETCON_DPROTO_KEY] != "":
                dport.layer4_protocol = win_vars[_NETCON_DPROTO_KEY]
                dport.layer4_protocol.condition = "Equals"
            dst_addr.port = dport
        if _NETCON_DEST_KEY in win_vars and win_vars[_NETCON_DEST_KEY] != "":
            dst_ip.category = "ipv4-addr"
            dst_ip.is_source = False
            dst_ip.address_value = win_vars[_NETCON_DEST_KEY]
            dst_ip.address_value.condition = "Equals"
        if _NETCON_DSPOOFED_KEY in win_vars:
            if (win_vars[_NETCON_DSPOOFED_KEY] is True) or (win_vars[_NETCON_DSPOOFED_KEY] == "1"):
                dst_ip.is_spoofed = True
            else:
                dst_ip.is_spoofed = False
        dst_addr.ip_address = dst_ip

        # Attach src/dst to connection
        node.source_socket_address = src_addr
        node.destination_socket_address = dst_addr

        return node

    def create_user_agent(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  useragent, related
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(5400) setUserAgent: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                "\n",
            )

        if stix_type == "xml":
            parent.title = "Malicious User-Agent Indicator"

        node = cybox.objects.http_session_object.HTTPSession()
        # Add UA
        if _UA_VALUE_KEY in win_vars:
            fields = cybox.objects.http_session_object.HTTPRequestHeaderFields()
            fields.user_agent = win_vars[_UA_VALUE_KEY]
            fields.user_agent.condition = "Equals"
            header = cybox.objects.http_session_object.HTTPRequestHeader()
            header.parsed_header = fields
            request = cybox.objects.http_session_object.HTTPClientRequest()
            request.http_request_header = header
            req_res = cybox.objects.http_session_object.HTTPRequestResponse()
            req_res.http_client_request = request
            node.http_request_response = [req_res]
        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper(5500) setUserAgent: UserAgent")
        else:
            if self._debug:
                print("STIXHelper(5600) setUserAgent: subUserAgent")

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        return node

    # End create_user_agent

    def create_registry(self, win_vars, parent, guid, stix_type, update=False):
        """
        Creates a new observable attached to given node
        If root: node is Observable and parent is Indicator
        If sub:  node is Observable and parent is Observable
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  hive, key, name, data, related
        @param node<stix.indicator.indicator.Indicator> parent node
        @param top<bool> True if top level; otherwise sub-observable
        @param stix_type - The type of STIX: xml or ais
        @param update<bool> False(default) if new; True if updating
        @return observable reference
        """
        if self._debug:
            print(
                "STIXHelper(6000) setRegistry: vars=",
                win_vars,
                " guid=",
                guid,
                " parent=",
                type(parent),
                "\n",
            )

        if stix_type == "xml":
            parent.title = "Malicious Registry Indicator"

        node = cybox.objects.win_registry_key_object.WinRegistryKey()
        if _REG_HIVE_KEY in win_vars and win_vars[_REG_HIVE_KEY] != "":
            node.hive = win_vars[_REG_HIVE_KEY]
            node.hive.condition = "Equals"
        if _REG_KEY_KEY in win_vars and win_vars[_REG_KEY_KEY] != "":
            node.key = win_vars[_REG_KEY_KEY]
            node.key.condition = "Equals"
        if _REG_NAME_KEY in win_vars or _REG_DATA_KEY in win_vars:
            val = cybox.objects.win_registry_key_object.RegistryValue()
            if _REG_NAME_KEY in win_vars and win_vars[_REG_NAME_KEY] != "":
                val.name = win_vars[_REG_NAME_KEY]
                val.name.condition = "Equals"
            if _REG_DATA_KEY in win_vars and win_vars[_REG_DATA_KEY] != "":
                val.data = win_vars[_REG_DATA_KEY]
                val.data.condition = "Equals"
            node.values = cybox.objects.win_registry_key_object.RegistryValues(val)

        if parent.__class__ == stix.indicator.indicator.Indicator:
            if not update:
                obj = cybox.core.Object(node)
                obj.id_ = guid
                obs = cybox.core.Observable(obj)
                parent.add_observable(obs)
            if self._debug:
                print("STIXHelper(6100) setRegistry: Registry")
        else:
            if self._debug:
                print("STIXHelper(6200) setRegistry: subRegistry")

        if _RELATED_KEY in win_vars and win_vars[_RELATED_KEY] != "":
            if not update:
                parent.add_related(node, win_vars[_RELATED_KEY], inline=True)

        return node

    # End create_registry

    def _get_indicator(self, rtn, parent):
        """
        This is a private method called on only top level indicators
        Reads in parsed XML and creates a dictionary of attributes
        @param parent<> The xml node
        @return rtn<dict> the found attributes in the xml node
        """

        if self._debug:
            print(
                "STIXHelper(6300) get_indicator: rtn=",
                rtn,
                " parent=",
                type(parent),
                "\n",
            )

        if hasattr(parent, "description") and hasattr(parent.description, "value"):
            rtn[_IND_DESC_KEY] = parent.description.value

        if hasattr(parent, "kill_chain_phases"):
            if self._debug:
                print(
                    "STIXHelper(6400) get_indicator, killchain=",
                    dir(parent.kill_chain_phases),
                )

            if hasattr(parent.kill_chain_phases, "to_dict"):
                kill_dict = parent.kill_chain_phases.to_dict()
                if "kill_chain_phases" in kill_dict.keys():
                    kill_list = kill_dict["kill_chain_phases"]
                    kill_phase = kill_list[0]
                    if "phase_id" in kill_phase:
                        kill_id = kill_phase["phase_id"]
                    if "kill_chain_id" in kill_phase:
                        kill_id = kill_phase["phase_id"]
                    for item in self._kill_chains:
                        if item[2] == kill_id:
                            rtn[_IND_PHASE_KEY] = item[1]
                            break

        # Get TLP and FOUO
        if hasattr(parent.handling, "markings"):
            for item in parent.handling.markings:
                for z in item.marking_structures:
                    if hasattr(z, "color"):
                        rtn[_IND_TLP_KEY] = z.color
                    elif hasattr(z, "terms_of_use"):
                        fouo = z.terms_of_use
                        if fouo is not None and "FOUO" in fouo:
                            rtn[_IND_FOUO_KEY] = True

        # Get type
        if len(parent.indicator_types) > 0:
            rtn[_IND_TYPE_KEY] = parent.indicator_types[0].value

        # Sighting
        node = parent.sightings
        if node != {} and node is not None:
            for item in node:
                timestamp = list(str(item.timestamp))
                if len(timestamp) > 10:
                    timestamp[10] = "T"
                rtn[_IND_SIGHTED_KEY] = "".join(timestamp)

        if self._debug:
            print("STIXHelper(6500) get_indicator: Exiting, node=", node)
        return rtn

    def create_indicator(self, win_vars, guid, stix_type):
        """
        Creates a stix indicator structure
        @param win_vars<dict> Contains key:value attributes from GUI
               Keys:  which, tlp, desc, url, sighted, phase, type
        @param guid<string> The id= value
        @param stix_type - The type of STIX: xml or ais
        @return<stix.indicator.indicator.Indicator> indicator
        """
        indicator = stix.indicator.Indicator(id_=guid)
        self._stix_package.add_indicator(indicator)

        if self._debug:
            print(
                "STIXHelper(6600) setIndicator: vars=",
                win_vars,
                " indicator=",
                type(indicator),
                "\n",
            )

        if indicator is not None:
            if "desc" in win_vars:
                indicator.description = win_vars["desc"]
            if "type" in win_vars:
                if win_vars["type"] in self._indicator_types:
                    if (win_vars["type"] == "Benign") or (win_vars["type"] == "Compromised"):
                        term = VocabString(win_vars["type"])
                    else:
                        term = win_vars["type"]
                    indicator.indicator_types = [term]
                else:
                    print("setIndicator: Bad indicator type! " + win_vars["type"])
            if "sighted" in win_vars:
                indicator.sightings.sightings_count = 1

                s = stix.indicator.sightings.Sighting(win_vars["sighted"])
                indicator.sightings.append(s)

            if "phase" in win_vars:
                index = -1
                if win_vars["phase"] == "Reconnaissance":
                    index = 0
                if win_vars["phase"] == "Weaponization":
                    index = 1
                if win_vars["phase"] == "Delivery":
                    index = 2
                if win_vars["phase"] == "Exploitation":
                    index = 3
                if win_vars["phase"] == "Installation":
                    index = 4
                if win_vars["phase"] == "Command and Control":
                    index = 5
                if win_vars["phase"] == "Actions on Objectives":
                    index = 6
                if index != -1:
                    which = self._kill_chains[index]
                    ordinality = which[0]
                    name = which[1]
                    ident = which[2]
                    phase = stix.common.kill_chains.KillChainPhaseReference()
                    phase.phase_id = ident
                    phase.ordinality = ordinality
                    phase.name = name
                    phase.kill_chain_id = "stix:KillChain-af3e707f-2fb9-49e5-8c37-14026ca0a5ff"
                    indicator.kill_chain_phases.append(phase)

        return indicator


def _get_fouo():
    """
    Returns the standard FOR OFFICIAL USE ONLY BLOCK
    @returns String containing FOUO block
    """
    rtn = "WARNING: This document is FOR OFFICIAL USE ONLY (FOUO). "
    rtn = rtn + "It contains information that may be exempt from public "
    rtn = rtn + "release under the Freedom of Information Act (5 U.S.C. 552). It"
    rtn = rtn + " is to be controlled, stored, handled, transmitted, distributed,"
    rtn = rtn + " and disposed of in accordance with DHS policy relating to FOUO "
    rtn = rtn + "information and is not to be released to the public or other "
    rtn = rtn + 'personnel who do not have a valid "need-to-know" without prior '
    rtn = rtn + "approval of an authorized DHS official."
    return rtn


def _get_tlp(color):
    """
    Returns the Traffic Light Protocol associated with a color
    @param color - String like "RED" or "GREEN" or "WHITE" or "AMBER"
    @return Sting containing text related to TLP color
    """
    terms_of_use = "DISCLAIMER: CISA has not independently verified this information. CISA does not provide "
    terms_of_use = (
        terms_of_use + "any warranties of any kind regarding this information. The information in this report "
    )
    terms_of_use = (
        terms_of_use + 'is being provided "as is" for informational purposes only. CISA does not endorse any '
    )
    terms_of_use = (
        terms_of_use + "commercial entity, product, company, or service, including any entities, products, or "
    )
    terms_of_use = (
        terms_of_use + "services linked or referenced within this document. Any reference to specific commercial "
    )
    terms_of_use = (
        terms_of_use + "entities, products, processes, or services by service mark, trademark, manufacturer, or "
    )
    terms_of_use = (
        terms_of_use + "otherwise, does not constitute or imply endorsement, recommendation, or favoring by CISA. "
    )
    terms_of_use = terms_of_use + "This "
    if color == "RED":
        terms_of_use = terms_of_use + "This document is distributed as TLP:RED: "
        terms_of_use = terms_of_use + "Not for disclosure, restricted to participants only. "
        terms_of_use = terms_of_use + "Recipients may not share TLP:RED information with any "
        terms_of_use = terms_of_use + "parties outside of their specific exchange, meeting, or "
        terms_of_use = terms_of_use + "conversation in which it was originally disclosed. In the "
        terms_of_use = terms_of_use + "context of a meeting, for example, TLP:RED information is "
        terms_of_use = terms_of_use + "limited to those present at the meeting. In most "
        terms_of_use = terms_of_use + "circumstances, TLP:RED should be exchanged verbally or in "
        terms_of_use = terms_of_use + "person. "
    elif color == "AMBER":
        terms_of_use = (
            terms_of_use + "document is being shared subject to Traffic Light Protocol (TLP) marking TLP:AMBER. "
        )
        terms_of_use = (
            terms_of_use + "TLP:AMBER means that recipients may share TLP:AMBER information with members of their "
        )
        terms_of_use = (
            terms_of_use + "own organization and its clients on a need-to-know basis to protect their organization "
        )
        terms_of_use = terms_of_use + "and its clients and prevent further harm. "
    elif color == "GREEN":
        terms_of_use = (
            terms_of_use + "document is being shared subject to Traffic Light Protocol (TLP) marking TLP:GREEN. "
        )
        terms_of_use = (
            terms_of_use + "TLP:GREEN means that recipients may share TLP:GREEN information with peers and partner "
        )
        terms_of_use = (
            terms_of_use + "organizations within their community, but not via publicly accessible channels. Unless "
        )
        terms_of_use = (
            terms_of_use + "otherwise specified, TLP:GREEN information may not be shared outside of the cybersecurity "
        )
        terms_of_use = terms_of_use + "or cyber defense community. "
    elif color == "WHITE":
        terms_of_use = (
            terms_of_use + "document is being shared subject to Traffic Light Protocol (TLP) marking TLP:WHITE. "
        )
        terms_of_use = (
            terms_of_use
            + "TLP:WHITE means that recipients may share this information without restriction. Information "
        )
        terms_of_use = terms_of_use + "is subject to standard copyright rules "
    terms_of_use = terms_of_use + "For more information on the Traffic Light Protocol, "
    terms_of_use = (
        terms_of_use + "see https://www.cisa.gov/news-events/news/traffic-light-protocol-tlp-definitions-and-usage. "
    )
    return terms_of_use


# MKPATT

if __name__ == "__main__" and len(sys.argv) == 1:
    print(__doc__)
